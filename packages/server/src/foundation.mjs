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
// The foundation of a design system, as one view (docs/REDESIGN.md, "The foundation"): every token drawn by what it is, whatever the tokens
// file says of its type; what the tokens lack filled from what the site's own CSS gives (its custom properties, the values its stylesheets
// write), marked as such; the roles colours play and how text reads on its ground; and what is missing or broken, said. A design system
// written by hand or half way is still shown whole.
//   kindOfValue(v)                       what a value is, from the value alone: color, fontFamily, shadow, dimension, fontWeight, duration, border, number
//   foundationOf({ pack, texts, site, inv })   the view: { colours, families, sizes, radii, spacing, measures, shadows, borders, others, weights, lineHeights,
//     letterSpacing, gaps, breakpoints, buttons, roles, contrast, missing, broken, counts }
//     pack: the design system parsed (design-pack.mjs); texts: its files' text, to find references ({group.name}); site: what the site's CSS
//     gives every page (site-css.mjs); inv: what its stylesheets write (design-inventory.mjs)
import { resolved } from './site-css.mjs';

const COLOR = /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|transparent|currentcolor|black|white)$/i;
const LENGTH = /^-?\d*\.?\d+(px|rem|em|%|vh|vw|ch)$|^0$/i;
const GENERIC = /^(serif|sans-serif|monospace|system-ui|cursive|fantasy|ui-[a-z-]+|-apple-system|blinkmacsystemfont)$/i;
// what a value is, read from the value itself (a token with no $type, a custom property of the site's CSS)
export function kindOfValue(value) { const v = String(value ?? '').trim(); if (!v) return 'other';
  if (COLOR.test(v)) return 'color'; if (LENGTH.test(v)) return 'dimension'; if (/^\d*\.?\d+m?s$/i.test(v)) return 'duration';
  if (/^(none|(inset\s+)?-?\d*\.?\d+(px|rem|em)?(\s+-?\d*\.?\d+(px|rem|em)?){1,3}\s+\S.*)$/i.test(v) && (v === 'none' || /#|rgb|hsl|var\(/i.test(v)) && !/\b(solid|dashed|dotted|double)\b/i.test(v)) return v === 'none' ? 'other' : 'shadow';
  if (/^(\d*\.?\d+(px|rem|em)\s+)?(solid|dashed|dotted|double)\b/i.test(v) || /^-?\d*\.?\d+(px|rem|em)\s+(solid|dashed|dotted|double)\b/i.test(v)) return 'border';
  if (/^([1-9]00|normal|bold|bolder|lighter)$/i.test(v)) return 'fontWeight'; if (/^-?\d*\.?\d+$/.test(v)) return 'number';
  // a font stack: names separated by commas, at least one quoted or a generic family; or one quoted name
  const parts = v.split(',').map((p) => p.trim()).filter(Boolean); if (parts.length && parts.every((p) => /^("[^"]+"|'[^']+'|[a-z][\w -]*)$/i.test(p)) && (parts.length > 1 || /^["']/.test(parts[0])) && parts.some((p) => /^["']/.test(p) || GENERIC.test(p))) return 'fontFamily';
  return 'other'; }
const TYPES = { color: 'color', fontfamily: 'fontFamily', dimension: 'dimension', shadow: 'shadow', fontweight: 'fontWeight', duration: 'duration', border: 'border', number: 'number' };
// which measure a dimension is, from its name: a corner, a space, a type size, else a measure of the layout (a container, a bar's height)
const dimOf = (name) => (/radius|corner|round/i.test(name) ? 'radii' : /(^|[.\-_])(space|spacing|gap|gutter|band|inset|padding|margin|stack)([.\-_]|$)/i.test(name) ? 'spacing' : /font-?size|type-?scale|(^|[.\-_])(text|heading|body|display|title|size)([.\-_]|$)/i.test(name) && !/container|width|height|max|min/i.test(name) ? 'sizes' : 'measures');
// the role a colour plays, from its name (a button's own, or what stands on another colour, is none of the page's)
const roleOf = (name) => (/(^|[.\-_])(button|btn|on)([.\-_]|$)/i.test(name) ? '' : /(^|[.\-_])(text|ink|body|foreground|fg)([.\-_]|$)/i.test(name) ? 'text' : /(^|[.\-_])(background|ground|surface|paper|bg|canvas)([.\-_]|$)/i.test(name) ? 'background' : /(^|[.\-_])link([.\-_]|$)/i.test(name) ? 'link' : /(^|[.\-_])(accent|primary|brand|action)([.\-_]|$)/i.test(name) ? 'accent' : '');

// how a colour reads on a ground (WCAG contrast ratio); null when either is no plain colour
const rgbOf = (c) => { const s = String(c || '').trim().toLowerCase(); const named = { black: '#000000', white: '#ffffff' }[s]; const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(named || s);
  if (h) { const x = h[1].length === 3 ? [...h[1]].map((ch) => ch + ch).join('') : h[1]; return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)); } const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(s); return m ? m.slice(1, 4).map(Number) : null; };
const lum = (rgb) => { const [r, g, b] = rgb.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function contrastOf(fg, bg) { const a = rgbOf(fg), b = rgbOf(bg); if (!a || !b) return null; const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100; }

const count = (xs) => { const m = new Map(); for (const x of xs) m.set(x, (m.get(x) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
const px = (v) => { const m = /^(-?\d*\.?\d+)(px|rem|em)$/.exec(String(v).trim()); return m ? Number(m[1]) * (m[2] === 'px' ? 1 : 16) : NaN; };
const short = (p) => String(p || '').split('.').pop().replace(/^--/, '');

export function foundationOf({ pack = null, texts = {}, site = null, inv = [] } = {}) {
  const tokens = (pack?.tokens || []).filter((t) => t && t.css); const vars = { ...(site?.vars || {}) }; for (const t of tokens) if (t.value !== '' && !(t.css in vars)) vars[t.css] = t.value;
  const out = { colours: [], families: [], sizes: [], radii: [], spacing: [], measures: [], shadows: [], borders: [], others: [] }; let untyped = 0; const have = new Set(tokens.map((t) => t.css));
  const put = (kind, name, item) => { const group = kind === 'color' ? 'colours' : kind === 'fontFamily' ? 'families' : kind === 'shadow' ? 'shadows' : kind === 'border' ? 'borders' : kind === 'dimension' ? dimOf(name) : 'others'; out[group].push({ ...item, kind }); };
  // every token, by what it is: its $type when it has one this view knows, else its value
  // (a value that names another token inside it, "{group.name}", reads as that token's value)
  const byPath = new Map(tokens.map((t) => [t.path, t])); const inner = (v, depth = 0) => (depth > 5 ? String(v) : String(v).replace(/\{([\w-]+(?:\.[\w-]+)+)\}/g, (all, p) => (byPath.has(p) ? inner(byPath.get(p).value, depth + 1) : all)));
  for (const t of tokens) { const value = resolved(inner(t.value), vars).trim(); const typed = TYPES[String(t.type || '').toLowerCase()]; const kind = typed || kindOfValue(value); if (!typed && kind !== 'other') untyped += 1;
    put(kind, t.path, { name: short(t.path), path: t.path, css: t.css, value, ...(t.value !== value ? { points: t.value } : {}), role: t.role || (kind === 'color' ? roleOf(t.path) : ''), from: 'tokens', ...(typed || kind === 'other' ? {} : { untyped: true }), ...(t.description ? { description: String(t.description).slice(0, 160) } : {}) }); }
  // what the site's CSS defines for every page and the tokens do not have: its custom properties, by what their value is
  for (const [name, raw] of Object.entries(site?.vars || {})) { if (have.has(name)) continue; const value = resolved(raw, vars).trim(); const kind = kindOfValue(value); if (kind === 'other' || kind === 'number') continue;
    put(kind, name, { name: short(name), css: name, value, role: kind === 'color' ? roleOf(name) : '', from: 'css' }); }
  // what its stylesheets write, where neither the tokens nor a custom property say it: the sizes of type, the corners, the spacing of its
  // sections, its shadows, its lines, most used first
  const lit = (group, props, where = null) => count(inv.filter((e) => e.group === group && !e.token && (!props || props.test(e.prop)) && (!where || where.test(e.selector))).map((e) => e.value.replace(/(^|\s)\.(\d)/g, '$10.$2')));
  const fill = (key, list, kind, n, ok = () => true) => { if (out[key].length) return; for (const [value, uses] of list.filter(([v]) => ok(v)).slice(0, n)) out[key].push({ name: '', value, kind, from: 'css', uses }); };
  fill('sizes', lit('type', /^font-size$/), 'dimension', 9, (v) => LENGTH.test(v)); out.sizes.sort((a, b) => (px(b.value) || 0) - (px(a.value) || 0));
  fill('radii', lit('radius'), 'dimension', 6, (v) => LENGTH.test(v) && v !== '0'); fill('spacing', lit('space', /^(padding|margin)(-(top|bottom|block))?$/, /section/i), 'dimension', 6, (v) => v !== '0' && !/auto/.test(v));
  fill('shadows', lit('shadow', /^box-shadow$/), 'shadow', 4, (v) => kindOfValue(v) === 'shadow'); fill('borders', lit('border', /^border(-(top|bottom|left|right))?$/), 'border', 4, (v) => kindOfValue(v) === 'border');
  // what else its stylesheets write, whatever the tokens have: weights (named ones by their number), line heights, letter spacing, gaps, and
  // the widths its media queries turn at; each a value written out, most used first; none is an empty list
  const wrote = (list) => { const m = new Map(); for (const [v, n] of list) if (v) m.set(v, (m.get(v) || 0) + n); return [...m].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([value, uses]) => ({ name: '', value, from: 'css', uses })); };
  const plain = (group, prop, map = (v) => v) => wrote(lit(group, prop).map(([v, n]) => [map(v), n])); const size = (v) => (/^-?\d*\.?\d+(px|rem|em|%)?$/.test(v) ? v : '');
  const widths = inv.flatMap((e) => [...new Set([...String(e.media || '').matchAll(/(?:(?:min|max)-width\s*:|width\s*[<>]=?)\s*(\d*\.?\d+(?:px|r?em))/gi)].map((m) => m[1].toLowerCase()))]);
  const written = { weights: plain('type', /^font-weight$/, (v) => ({ normal: '400', bold: '700' })[v.toLowerCase()] || (/^[1-9]\d{0,2}$/.test(v) ? v : '')), lineHeights: plain('type', /^line-height$/, size), letterSpacing: plain('type', /^letter-spacing$/, size),
    gaps: plain('space', /^(gap|row-gap|column-gap)$/, (v) => (v === '0' ? '' : size(v))), breakpoints: wrote(count(widths)) };
  // the roles colours play: what a token says of itself, else what the site's CSS does with them (the body's colour and ground, a link's
  // colour, the button's ground)
  const roles = {}; const named = (css) => out.colours.find((c) => c.css === css) || null; const byName = (from) => { for (const c of out.colours) if (c.role && c.from === from && !roles[c.role]) roles[c.role] = { value: c.value, name: c.name, css: c.css, from: c.from }; };
  // (a custom property of the site's own is a role by its name only where no rule says it: --text-muted is not the body's colour)
  byName('tokens');
  const used = (sel, prop) => inv.find((e) => sel.test(e.selector) && !e.media && !e.state && prop.test(e.prop) && (COLOR.test(resolved(e.value, vars).trim())));
  for (const [role, sel, prop] of [['text', /^(body|html|:root|html, ?body)$/, /^color$/], ['background', /^(body|html|:root|html, ?body)$/, /^background(-color)?$/], ['link', /^a(:any-link)?(, ?a:any-link)?$/, /^color$/], ['accent', /^(a\.button(:any-link)?(, ?button\.button)?|\.button)$/, /^background(-color)?$/], ['on-accent', /^(a\.button(:any-link)?(, ?button\.button)?|\.button)$/, /^color$/]]) { if (roles[role]) continue; const e = used(sel, prop); if (!e) continue;
    const css = /var\(\s*(--[\w-]+)/.exec(e.value)?.[1] || ''; const c = css ? named(css) : null; roles[role] = { value: resolved(e.value, vars).trim(), name: c?.name || '', css, from: 'css', rule: `${e.selector} { ${e.prop} }` }; if (c && !c.role && role !== 'on-accent') c.role = role; }
  byName('css'); for (const c of out.colours) if (c.from === 'css' && c.role && roles[c.role]?.css && roles[c.role].css !== c.css) c.role = '';
  // where a role's colour is written, for a change of it alone: the rules that give it (the site's own, whatever state left out), and the token when
  // that says nothing else (named for the role, or used by these rules only); a colour other places share is never changed for them
  const ALONE = { text: /^(body|html|:root)$/, background: /^(body|html|:root)$/, link: /^a(:any-link|:link)?$/, accent: /^(a|button)?\.button(\.[\w-]+|:any-link|:link)*$/, 'on-accent': /^(a|button)?\.button(\.[\w-]+|:any-link|:link)*$/ };
  const placeOf = (role) => { const r = roles[role]; const prop = /^(background|accent)$/.test(role) ? /^background(-color)?$/ : /^color$/; const by = !r.rule; // (by: known by its name)
    const points = (e) => r.css && /^var\(\s*(--[\w-]+)\s*\)$/.exec(e.value)?.[1] === r.css; const same = inv.filter((e) => !e.state && prop.test(e.prop) && (by ? points(e) : resolved(e.value, vars).trim() === r.value && e.selector.split(/,(?![^(]*\))/).every((x) => ALONE[role].test(x.trim()))));
    const path = tokens.find((t) => t.css === r.css)?.path || ''; const uses = r.css ? inv.filter((e) => new RegExp(`var\\(\\s*${r.css}(?![\\w-])`).test(e.value)).length : 0; const own = path && (by || uses <= same.length) ? path : '';
    return { role, name: r.name || '', css: r.css || '', ...(own ? { path: own } : {}), n: same.length, shared: Math.max(0, uses - same.length), rules: same.slice(0, 60).map(({ file, media, selector, prop: p }) => ({ file, media, selector, prop: p })) }; };
  const pairs = [['text', 'background'], ['link', 'background'], ['on-accent', 'accent']]; const contrast = [];
  for (const [a, b] of pairs) { if (!roles[a] || !roles[b]) continue; const ratio = contrastOf(roles[a].value, roles[b].value); if (ratio != null) contrast.push({ pair: a === 'on-accent' ? 'button text on the accent' : `${a} on the ${b}`, fg: roles[a].value, bg: roles[b].value, ratio, ok: ratio >= 4.5, fgOf: placeOf(a), bgOf: placeOf(b) }); }
  // what is missing: a part of a foundation the tokens do not have (with what was read from the CSS in its place), a role nothing plays
  const missing = []; const fromCss = (key) => out[key].filter((x) => x.from === 'css').length; const inTokens = (key) => out[key].some((x) => x.from === 'tokens');
  for (const [key, what] of [['colours', 'colours'], ['families', 'font families'], ['sizes', 'type scale'], ['radii', 'corner radii'], ['spacing', 'spacing scale']]) if (!inTokens(key)) missing.push(`No ${what} in the tokens${fromCss(key) ? `: ${fromCss(key)} read from the CSS` : ', and none found in the CSS'}`);
  for (const r of ['text', 'background', 'accent', 'link']) if (!roles[r]) missing.push(`Nothing says which colour is the ${r}${r === 'accent' ? ' (the action colour)' : ''}`);
  if (untyped) missing.push(`${untyped} token${untyped === 1 ? ' has' : 's have'} no type and ${untyped === 1 ? 'is' : 'are'} read by ${untyped === 1 ? 'its' : 'their'} value`);
  // what is broken: a value that points at a name nothing defines, a reference in the system's own files ({group.name}) to no token
  const broken = []; for (const t of tokens) for (const m of String(t.value).matchAll(/var\(\s*(--[\w-]+)/g)) if (!(m[1] in vars)) broken.push(`${t.path} points to ${m[1]}, which nothing defines`);
  const paths = new Set(tokens.map((t) => t.path)); const refs = new Map(); for (const [file, text] of Object.entries(texts || {})) { if (/^tokens\//.test(file)) continue; for (const m of String(text || '').matchAll(/\{([a-z][\w-]*(?:\.[\w-]+)+)\}/gi)) { if (paths.has(m[1])) continue; refs.set(m[1], [...new Set([...(refs.get(m[1]) || []), file])]); } }
  for (const [ref, files] of [...refs].slice(0, 12)) broken.push(`{${ref}} is referenced in ${files.slice(0, 2).join(' and ')}${files.length > 2 ? ` and ${files.length - 2} more` : ''}, and no token has that name`);
  for (const c of contrast) if (!c.ok) broken.push(`The ${c.pair} reads at ${c.ratio}:1, under 4.5:1`);
  const all = Object.values(out).flat(); const cap = (xs, n) => xs.slice(0, n);
  return { colours: cap(out.colours, 48), families: cap(out.families, 12), sizes: cap(out.sizes, 14), radii: cap(out.radii, 10), spacing: cap(out.spacing, 14), measures: cap(out.measures, 12), shadows: cap(out.shadows, 8), borders: cap(out.borders, 8), others: cap(out.others, 12),
    ...written, buttons: site?.button ? { selector: site.button.selector, kinds: site.button.kinds || [] } : null,
    roles, contrast, missing, broken: [...new Set(broken)].slice(0, 20), counts: { tokens: tokens.length, drawn: all.length, fromTokens: all.filter((x) => x.from === 'tokens').length, fromCss: all.filter((x) => x.from === 'css').length, untyped, missing: missing.length, broken: new Set(broken).size } }; }

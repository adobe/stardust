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
// A design-system request reaches everywhere its idea applies (docs/REDESIGN.md, "A request reaches the site's CSS"). A site's CSS draws
// much of its design outside the tokens: a shadow, a radius or a section's spacing written in a block's stylesheet. Changing a token then
// changes only what reads it. So a request is given the inventory: every declaration of the site's stylesheets its idea touches (file,
// media query, selector, property, value, token or literal), each with a number; it answers with the tokens it changes and the declarations
// it overrides, by number, so an override is always an exact rule of the site (never a guessed selector, never a site-wide catch-all), and
// what it left as written is counted.
//   walkCss(css)                 every style rule with the media queries around it: [{ selector, media, decls: [{ prop, value, important }] }]
//   inventoryOf(files)           the design declarations of [{ path, css }]: [{ at, file, media, selector, state, prop, group, value, token, important }]
//   inventoryIndex(inv)          what the site's CSS writes, in short (per property, its values and how often): for the request's first reading
//   inventoryFor(inv, needs)     the declarations a request asks to see: { entries, text, cut }
//   overridesOf(inv, list)       the model's overrides by number, checked: { overrides: [{ file, media, selector, set }], problems }
//   tiedAfter(inv, overrides)    the site's later rules of the same weight, which an override would win over: put after it as the site has them
//   mergeOverrides(text, list)   a draft's stylesheet for one file with these rules put in (a rule it had is changed in place)
//   nameProblem(token, value)    a token whose name would stop meaning what it says (black holding purple, a shadow holding a border)
//   renameOf(path, value)       the path a token would have if its name said its new colour (acme.plum holding a green: acme.green), else null
//   straysOf(e, set, …)         the colours of a declaration that nobody asked to change and an override would lose
//   readSiteSheets(get, url, blocks)  the site's stylesheets as it serves them: the shared ones and each block's
const strip = (css) => String(css || '').replace(/\/\*[\s\S]*?\*\//g, '');
function declsOf(body) { const out = []; let depth = 0, q = '', cur = '';
  for (const ch of String(body)) { if (q) { cur += ch; if (ch === q) q = ''; continue; } if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '(') depth += 1; else if (ch === ')') depth = Math.max(0, depth - 1); if (ch === ';' && !depth) { out.push(cur); cur = ''; } else cur += ch; }
  if (cur.trim()) out.push(cur);
  return out.map((d) => { const i = d.indexOf(':'); if (i < 0) return null; const raw = d.slice(i + 1).trim(); const important = /!\s*important\s*$/i.test(raw); return { prop: d.slice(0, i).trim().toLowerCase(), value: raw.replace(/\s*!\s*important\s*$/i, '').replace(/\s+/g, ' '), important }; }).filter((d) => d && d.prop); }
// a stylesheet walked: conditional at-rules (@media, @supports, @container, @layer) are the context of the rules inside them; the others
// (@font-face, @keyframes, @page) are passed over
export function walkCss(css) { const s = strip(css); const out = []; const stack = []; let i = 0, start = 0;
  while (i < s.length) { const ch = s[i];
    if (ch === '{') { const pre = s.slice(start, i).trim().replace(/\s+/g, ' ');
      if (/^@(media|supports|container|layer)\b/i.test(pre)) { stack.push(pre); start = i + 1; }
      else if (pre.startsWith('@')) { let d = 1; i += 1; while (i < s.length && d) { if (s[i] === '{') d += 1; else if (s[i] === '}') d -= 1; i += 1; } start = i; continue; }
      else { const end = s.indexOf('}', i); if (end < 0) break; if (pre) out.push({ selector: pre, media: stack.join(' | '), decls: declsOf(s.slice(i + 1, end)) }); i = end; start = end + 1; } }
    else if (ch === '}') { stack.pop(); start = i + 1; }
    else if (ch === ';' ) start = i + 1;
    i += 1; }
  return out; }

// the properties a design system speaks of, by what they are
const GROUPS = [['shadow', /^(box-shadow|text-shadow|filter)$/], ['border', /^(border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-(width|style|color))?|outline(-(width|style|color|offset))?)$/],
  ['radius', /^border(-(top|bottom)-(left|right))?-radius$/], ['colour', /^(color|background(-color)?|fill|stroke|text-decoration-color|caret-color|accent-color)$/],
  ['type', /^(font|font-family|font-weight|font-size|line-height|letter-spacing|text-transform)$/], ['space', /^(margin|padding)(-(top|right|bottom|left|block|inline)(-(start|end))?)?$|^(gap|row-gap|column-gap)$/]];
export const groupOf = (prop) => GROUPS.find(([, re]) => re.test(prop))?.[0] || null;
const STATE = /:(hover|focus(-visible|-within)?|active|visited|disabled|checked)\b/;
export function inventoryOf(files = []) { const inv = [];
  for (const f of files) for (const r of walkCss(f.css)) for (const d of r.decls) { const group = groupOf(d.prop); if (!group || !d.value || /^(inherit|initial|unset|revert)$/i.test(d.value)) continue;
    // (a background that is only a picture or a position is no colour of the system)
    if (group === 'colour' && d.prop === 'background' && /^(url\(|none$|no-repeat|center|top|left)/i.test(d.value) && !/#|rgb|hsl|var\(/i.test(d.value)) continue;
    inv.push({ at: inv.length + 1, file: f.path, media: r.media, selector: r.selector, state: STATE.exec(r.selector)?.[1] || '', prop: d.prop, group, value: d.value, token: /var\(\s*--/.test(d.value), important: d.important }); }
  return inv; }

const count = (xs, key) => { const m = new Map(); for (const x of xs) { const k = key(x); m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); };
// What the site's CSS writes, in short: per group and property, its values (most used first) with how many declarations and how many of them
// are literals (not a token). Small enough to go with every request; the request then asks for the declarations it needs.
export function inventoryIndex(inv, { values = 14 } = {}) { if (!inv.length) return '';
  const files = count(inv, (e) => e.file); const out = [`${inv.length} design declarations in ${files.length} stylesheets (${files.slice(0, 40).map(([f, n]) => `${f} ${n}`).join(', ')}${files.length > 40 ? '…' : ''}).`];
  for (const [g] of GROUPS) { const es = inv.filter((e) => e.group === g); if (!es.length) continue; const lines = [];
    for (const [prop, n] of count(es, (e) => e.prop).slice(0, 14)) { const of = es.filter((e) => e.prop === prop); const vs = count(of, (e) => e.value);
      lines.push(`  ${prop} (${n}, ${of.filter((e) => !e.token).length} literal): ${vs.slice(0, values).map(([v, k]) => `${v.slice(0, 70)} ×${k}`).join(' · ')}${vs.length > values ? ` · … ${vs.length - values} more values` : ''}`); }
    out.push(`${g}:\n${lines.join('\n')}`); }
  return out.join('\n'); }

// The declarations a request asks to see. needs: [{ property: a property or a group (shadow, border, radius, colour, type, space), value?: words
// its value contains, where?: words its selector or file contains }]. At most `max`, the literals first (a token's users change with the token).
export function inventoryFor(inv, needs, { max = 320 } = {}) { const list = (Array.isArray(needs) ? needs : []).filter((n) => n && typeof n === 'object').slice(0, 12); const hit = new Set();
  const has = (text, words) => !words || String(words).toLowerCase().split(/\s*\|\s*|\s*,\s*/).filter(Boolean).some((w) => text.toLowerCase().includes(w));
  for (const n of list) { const p = String(n.property || '').toLowerCase().trim(); if (!p) continue;
    for (const e of inv) if ((e.prop === p || e.group === p || (p === 'color' && e.group === 'colour') || (p === 'spacing' && e.group === 'space') || (p === 'font' && e.group === 'type')) && has(e.value, n.value) && has(`${e.selector} ${e.file}`, n.where)) hit.add(e.at); }
  const all = inv.filter((e) => hit.has(e.at)).sort((a, b) => (a.token - b.token) || (a.at - b.at)); const entries = all.slice(0, max);
  const text = entries.map((e) => `#${e.at} ${e.file}${e.media ? ` | ${e.media}` : ''} | ${e.selector} | ${e.prop}: ${e.value}${e.important ? ' !important' : ''}`).join('\n');
  return { entries, text, cut: all.length - entries.length, total: all.length }; }

const SAFE_VALUE = (v) => typeof v === 'string' && v.length <= 300 && !/[;{}<>\\]|url\s*\(|expression\s*\(|javascript:|@import/i.test(v);
// The model's overrides, by the numbers the inventory gave: [{ at: 12, set: { 'box-shadow': 'none', border: '1px solid var(--line)' } }]. Each
// becomes a rule with that declaration's own file, media query and selector: nothing else can be written. A value keeps !important only
// where the site's own declaration has it; a property is one the design system speaks of. { overrides, problems }
export function overridesOf(inv, list, { shown = null } = {}) { const by = new Map(inv.map((e) => [e.at, e])); const overrides = [], problems = []; const seen = new Map();
  for (const o of (Array.isArray(list) ? list : []).slice(0, 400)) { const e = by.get(Number(o?.at)); const set = o?.set && typeof o.set === 'object' ? o.set : null;
    if (!e || (shown && !shown.has(e.at))) { problems.push(`#${String(o?.at).slice(0, 12)} is not a declaration you were shown: an override names one by its number`); continue; }
    if (!set || !Object.keys(set).length) { problems.push(`#${e.at} sets nothing`); continue; }
    const clean = {}; for (const [k, raw] of Object.entries(set).slice(0, 12)) { const prop = String(k).toLowerCase().trim(); const v = String(raw ?? '').replace(/\s*!\s*important\s*$/i, '').trim();
      if (!groupOf(prop)) { problems.push(`#${e.at}: ${prop.slice(0, 40)} is not a property of the design (colour, border, shadow, radius, type, space)`); continue; }
      if (!v || !SAFE_VALUE(v)) { problems.push(`#${e.at}: ${prop} needs one plain value`); continue; } clean[prop] = e.important && prop === e.prop ? `${v} !important` : v; }
    if (!Object.keys(clean).length) continue; const key = `${e.file}\n${e.media}\n${e.selector}`; const had = seen.get(key);
    if (had) Object.assign(had.set, clean); else { const r = { at: e.at, file: e.file, media: e.media, selector: e.selector, set: clean }; seen.set(key, r); overrides.push(r); } }
  return { overrides, problems }; }

// A draft's stylesheets stand after all of the site's, so a rule overridden there also wins over the site's later rules of the same weight: a
// text colour set on every button (a.button:any-link) would take the place of the second kind's own (a.button.secondary), which nobody asked
// for. These are those later rules, for the overrides given: each with what the site writes in it, to be put after them (keep), so an override
// changes its rule as if it were edited where it stands. (same: how much a selector weighs, and whether both may be of one element, by their last
// part)
const weighs = (sel) => { let s = sel.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, '').replace(/:(is|not|has)\(/g, ' ('); const a = (s.match(/#[\w-]+/g) || []).length; s = s.replace(/#[\w-]+/g, ' '); const el = (s.match(/::[\w-]+/g) || []).length; s = s.replace(/::[\w-]+/g, ' ');
  const b = (s.match(/\.[\w-]+|\[[^\]]*\]|:[\w-]+/g) || []).length; s = s.replace(/\.[\w-]+|\[[^\]]*\]|:[\w-]+(\([^)]*\))?/g, ' '); return `${a},${b},${(s.match(/[a-z][\w-]*/gi) || []).length + el}`; };
const parts = (sel) => String(sel).split(/,(?![^(]*\))/).map((x) => x.trim()).filter(Boolean);
const lastOf = (sel) => { const x = sel.replace(/\([^()]*\)/g, '').trim().split(/[\s>+~]+/).pop() || ''; return { tag: /^[a-z][\w-]*/i.exec(x)?.[0].toLowerCase() || '', own: new Set((x.match(/[.#][\w-]+|\[[^\]]*\]/g) || [])), el: /::[\w-]+/.exec(x)?.[0] || '' }; };
const mayBeOne = (a, b) => { const x = lastOf(a), y = lastOf(b); if (x.el !== y.el || (x.tag && y.tag && x.tag !== y.tag)) return false; const [s, l] = x.own.size <= y.own.size ? [x, y] : [y, x]; if (!s.own.size && !(s.tag && s.tag === l.tag)) return false; return [...s.own].every((c) => l.own.has(c)); };
export function tiedAfter(inv, overrides, { max = 80 } = {}) { const id = (x) => `${x.file}\n${x.media || ''}\n${x.selector}`; const asked = new Map(); for (const o of overrides) asked.set(id(o), new Set([...(asked.get(id(o)) || []), ...Object.keys(o.set)]));
  const out = new Map(); const todo = []; const wide = (p) => p.replace(/^background-color$/, 'background');
  for (const o of overrides) for (const p of Object.keys(o.set)) { const e = inv.find((x) => id(x) === id(o) && wide(x.prop) === wide(p)); if (e && !e.important) todo.push(e); }
  const done = new Set(todo.map((e) => e.at));
  while (todo.length && out.size < max) { const s = todo.shift(); const sp = parts(s.selector).map((x) => [x, weighs(x)]);
    for (const t of inv) { if (t.at <= s.at || done.has(t.at) || t.important || wide(t.prop) !== wide(s.prop) || asked.get(id(t))?.has(t.prop)) continue;
      if (!parts(t.selector).some((y) => { const w = weighs(y); return sp.some(([x, k]) => k === w && mayBeOne(x, y)); })) continue;
      done.add(t.at); todo.push(t); const k = id(t); const r = out.get(k) || { file: t.file, media: t.media || '', selector: t.selector, set: {}, keep: true, at: t.at }; r.set[t.prop] = t.value; out.set(k, r); } }
  return [...out.values()].sort((a, b) => a.at - b.at).map(({ at: _at, ...r }) => r); }
// The site's declarations as a draft has them now: those its stylesheets override, with the draft's values
export function inDraft(inv, css) { const now = new Map(); for (const [f, t] of Object.entries(css || {})) for (const r of walkCss(t)) for (const d of r.decls) now.set(`${f}\n${r.media}\n${r.selector}\n${d.prop}`, d.value);
  return now.size ? inv.map((e) => { const v = now.get(`${e.file}\n${e.media}\n${e.selector}\n${e.prop}`); return v == null || v === e.value ? e : { ...e, value: v, token: /var\(\s*--/.test(v) }; }) : inv; }

// One file's stylesheet in a draft, with these rules put in: a rule the draft already has there (the same media query and selector) gets the
// new values, the others are added after it; the media queries are written as the site's own.
export function mergeOverrides(text, list) { const rules = walkCss(text).map((r) => ({ media: r.media, selector: r.selector, set: Object.fromEntries(r.decls.map((d) => [d.prop, `${d.value}${d.important ? ' !important' : ''}`])) }));
  // (one kept as the site writes it stands after what was changed: moved there when the draft has it already, with the draft's own values)
  for (const o of list) { const i = rules.findIndex((r) => r.media === (o.media || '') && r.selector === o.selector); const had = rules[i]; if (o.keep) { if (had) rules.splice(i, 1); rules.push({ media: o.media || '', selector: o.selector, set: { ...o.set, ...(had?.set || {}) } }); } else if (had) Object.assign(had.set, o.set); else rules.push({ media: o.media || '', selector: o.selector, set: { ...o.set } }); }
  const body = (r, pad) => `${pad}${r.selector} {\n${Object.entries(r.set).map(([k, v]) => `${pad}  ${k}: ${v};`).join('\n')}\n${pad}}`; const out = [];
  for (const m of [...new Set(rules.map((r) => r.media))].sort((a, b) => (a ? 1 : 0) - (b ? 1 : 0))) { const of = rules.filter((r) => r.media === m); if (!m) { out.push(...of.map((r) => body(r, ''))); continue; }
    const chain = m.split(' | '); out.push(`${chain.map((c, i) => `${'  '.repeat(i)}${c} {`).join('\n')}\n${of.map((r) => body(r, '  '.repeat(chain.length))).join('\n')}\n${chain.map((_, i) => `${'  '.repeat(chain.length - 1 - i)}}`).join('\n')}`); }
  return `${out.join('\n\n')}\n`; }

// ---------- honest names ----------
// a colour's family, from its value (#rgb, #rrggbb, rgb()): black, white, grey, red, orange, yellow, green, teal, blue, purple, pink; null when it is no plain colour
export function familyOf(value) { const s = String(value || '').trim().toLowerCase(); let r, g, b; const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s);
  if (h) { const x = h[1].length === 3 ? [...h[1]].map((c) => c + c).join('') : h[1]; [r, g, b] = [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)); }
  else { const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(s); if (!m) return null; [r, g, b] = m.slice(1, 4).map(Number); }
  const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, l = (mx + mn) / 2, d = mx - mn; const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (l < 0.1 || (l < 0.16 && sat < 0.25)) return 'black'; if (l > 0.94 && sat < 0.2) return 'white'; if (sat < 0.14) return 'grey';
  let hue = mx === r / 255 ? ((g - b) / 255 / d) % 6 : mx === g / 255 ? (b - r) / 255 / d + 2 : (r - g) / 255 / d + 4; hue = (hue * 60 + 360) % 360;
  return hue < 15 || hue >= 345 ? 'red' : hue < 45 ? 'orange' : hue < 70 ? 'yellow' : hue < 165 ? 'green' : hue < 195 ? 'teal' : hue < 255 ? 'blue' : hue < 300 ? 'purple' : 'pink'; }
const NAMES = { black: ['black'], white: ['white'], grey: ['grey'], gray: ['grey'], red: ['red'], orange: ['orange'], yellow: ['yellow'], gold: ['yellow', 'orange'], green: ['green'], teal: ['teal'], cyan: ['teal'], blue: ['blue'], navy: ['blue'], purple: ['purple'], violet: ['purple'], pink: ['pink'], magenta: ['pink'] };
// A token keeps its name's meaning. token: { path, css, value } as the draft has it; value: what a request would give it. A sentence when the
// name would lie (the request then makes a token named for what it is and points to it), else null.
export function nameProblem(token, value) { const name = `${token?.path || ''} ${token?.css || ''}`.toLowerCase(); const words = name.split(/[^a-z]+/).filter(Boolean);
  const fam = familyOf(value); const said = words.find((w) => NAMES[w]);
  if (fam && said && !NAMES[said].includes(fam)) return `${token.path} is named ${said} and would hold a ${fam}: keep it, make a token named for the new colour (e.g. ${token.path.replace(new RegExp(said, 'i'), fam)}, with its type) and point what should change to it with overrides`;
  if (words.includes('shadow') && !/^none$/i.test(String(value).trim())) { const layers = String(value).split(/,(?![^(]*\))/); const blur = layers.some((l) => { const px = (l.replace(/(rgba?|hsla?)\([^)]*\)/g, '').match(/-?[\d.]+(px|rem|em)?/g) || []).map(parseFloat); return (px[2] || 0) > 0; });
    if (!blur) return `${token.path} is a shadow and would hold a line (no blur): set it to none, make a border token for the line, and point what should have the line to it with overrides`; }
  return null; }

// ---------- a colour changed where it stands (the new interface) ----------
// more names people give colours, for the question after a change: does the token's name still say what it holds
const MORE = { plum: ['purple', 'pink'], maroon: ['red', 'pink'], burgundy: ['red', 'pink'], crimson: ['red', 'pink'], rose: ['pink', 'red'], coral: ['red', 'orange'], amber: ['orange', 'yellow'], olive: ['yellow', 'green'], lime: ['green', 'yellow'], mint: ['green', 'teal'], turquoise: ['teal'], aqua: ['teal'], sky: ['blue', 'teal'], indigo: ['blue', 'purple'], lilac: ['purple', 'pink'], lavender: ['purple', 'blue'], mauve: ['purple', 'pink'], brown: ['orange', 'red'] };
const namesOf = (w) => (Object.hasOwn(NAMES, w) ? NAMES[w] : Object.hasOwn(MORE, w) ? MORE[w] : null);
export function renameOf(path, value, taken = []) { const fam = familyOf(value); const said = String(path || '').toLowerCase().split(/[^a-z]+/).find((w) => namesOf(w)); if (!fam || !said || namesOf(said).includes(fam)) return null;
  const to = String(path).replace(new RegExp(`(^|[^a-z])${said}(?![a-z])`, 'i'), (m, b) => `${b}${fam}`); if (to === path) return null; for (let i = 1; i < 9; i += 1) { const p = i === 1 ? to : `${to}-${i}`; if (!taken.includes(p)) return p; } return null; }
// (the colours CSS has a word for that sites do write)
const HUES = { red: 0, crimson: 348, tomato: 9, orange: 39, gold: 51, yellow: 60, lime: 120, green: 120, teal: 180, cyan: 180, aqua: 180, blue: 240, navy: 240, indigo: 275, rebeccapurple: 270, purple: 300, magenta: 300, fuchsia: 300, violet: 300, hotpink: 330, deeppink: 328, maroon: 0 };
// a colour's hue, 0 to 360; null for one with none to speak of (white, black, a grey, a pale ground) or for what is no plain colour
export function hueOf(value) { const s = String(value || '').trim().toLowerCase(); let c; const h = /^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
  if (h) { const x = h[1].length === 3 ? [...h[1]].map((k) => k + k).join('') : h[1]; c = [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16) / 255); } else if (Object.hasOwn(HUES, s)) return HUES[s]; else { const l0 = /^hsla?\(\s*(-?[\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/.exec(s); if (l0) { const [H, S, L] = l0.slice(1, 4).map(Number); return S < 20 || L > 88 || L < 8 ? null : ((H % 360) + 360) % 360; }
    const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(s); if (!m) return null; c = m.slice(1, 4).map((x) => Number(x) / 255); }
  const [r, g, b] = c; const mx = Math.max(...c), mn = Math.min(...c), d = mx - mn, l = (mx + mn) / 2; if (!d || l > 0.88 || l < 0.08 || d / (1 - Math.abs(2 * l - 1)) < 0.2) return null;
  const k = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (k * 60 + 360) % 360; }
// A request changed some colours (from: what they were). Another colour in the same declaration (the red end of a gradient whose other end is the
// plum) stays, word for word, unless the request names it or the gradient itself. vars: the site's custom properties, to know what var(--x) is
export function straysOf(e, set, { from = [], text = '', vars = {} } = {}) { const was = from.map(hueOf).filter((h) => h != null); if (!was.length || /\b(gradients?|flat|solid)\b/i.test(text)) return [];
  const asked = text.replace(/\b(?:in)?to\b[^,.;]*/gi, ''); // (what it is changed into is no colour that may go)
  const solid = (raw) => { let v = raw; for (let i = 0; i < 4; i += 1) { const m = /^var\(\s*(--[\w-]+)/.exec(v); if (!m) return v; v = String(vars?.[m[1]] || ''); } return ''; };
  const colours = (v) => String(v).match(new RegExp(`#[0-9a-f]{3,8}\\b|(?:rgb|hsl)a?\\([^)]*\\)|var\\(\\s*--[\\w-]+\\s*\\)|(?<![\\w-])(?:${Object.keys(HUES).join('|')})(?![\\w-])`, 'gi')) || []; const now = Object.values(set).flatMap(colours).map((x) => solid(x).toLowerCase());
  return [...new Set(colours(e.value))].filter((raw) => { const c = solid(raw).toLowerCase(); const h = hueOf(c); if (h == null || now.includes(c)) return false; const fam = familyOf(c); if (fam && new RegExp(`\\b${fam}\\b`, 'i').test(asked)) return false;
    return was.every((w) => { const d = Math.abs(w - h); return Math.min(d, 360 - d) > 45; }); }); }

// ---------- the site's stylesheets ----------
// The shared ones (the page's head, the Edge Delivery conventional files, their imports) and each block's own (blocks/<name>/<name>.css), from
// the site's own origin: [{ path, css }] with paths as the repository has them (styles/styles.css). get: a fetch. missed: given a list, the paths
// that could not be read are put in it (one the site has not is no miss).
const CONVENTION = ['/styles/styles.css', '/styles/lazy-styles.css'];
export async function readSiteSheets(get, pageUrl, blocks = [], { max = 90, budget = 3000000, missed = [] } = {}) {
  let page; try { page = new URL(pageUrl); } catch { return []; } const origin = page.origin;
  const same = (href, base) => { try { const u = new URL(href, base); return u.origin === origin && /\.css$/i.test(u.pathname) ? u.pathname : null; } catch { return null; } };
  const text = async (path) => { try { const r = await get(`${origin}${path}`, { signal: AbortSignal.timeout(8000) }); if (r?.status === 404) return null; if (!r?.ok || (r.redirected && r.url && new URL(r.url).origin !== origin)) throw new Error('not read'); const t = await r.text(); return /^\s*<(!doctype|html)/i.test(t) ? null : t; } catch { missed.push(path); return null; } };
  const queue = []; const add = (p) => { if (p && !queue.includes(p)) queue.push(p); };
  const html = await text(page.pathname); if (html) for (const m of html.matchAll(/<link\b[^>]*>/gi)) { if (!/\brel\s*=\s*["']?[^"'>]*stylesheet/i.test(m[0])) continue; const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(m[0]); add(same(href?.[1] ?? href?.[2] ?? href?.[3] ?? '', page.href)); }
  CONVENTION.forEach(add); for (const b of [...new Set(blocks)].filter((n) => /^[a-z0-9-]{1,60}$/.test(n)).slice(0, 70)) add(`/blocks/${b}/${b}.css`);
  const files = []; let used = 0;
  for (let i = 0; i < queue.length && files.length < max && used < budget; i += 6) { const got = await Promise.all(queue.slice(i, i + 6).map(async (p) => [p, await text(p)]));
    for (const [p, css] of got) { if (css == null) continue; used += css.length; files.push({ path: p.replace(/^\//, ''), css: css.slice(0, 400000) });
      for (const m of strip(css).matchAll(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?/gi)) add(same(m[1], `${origin}${p}`)); } }
  return files; }

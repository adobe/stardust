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
// The design system's rules, checked in code on a change, whatever the model wrote (GENERATION.md, C9).
// - Tokens only: a raw value that is exactly one of the site's tokens is written as that token (`#081e3d` → `var(--color-navy)`): the
//   same value on this site, now tied to the system. A colour that no token has is reported, not changed.
// - Declared looks only: a change kept to a variant names a look the block's contract declares, or one made in Stardust (reach.look).

const COLOR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\([^)]*\)/gi;
// properties whose value is a colour, a length or a font: where a token can stand
const TOKEN_PROPS = /^(color|background(-color)?|border(-[a-z]+)*-color|border(-[a-z]+)?|outline(-color)?|fill|stroke|text-decoration-color|caret-color|accent-color|box-shadow|font-family|font-size|line-height|letter-spacing|gap|row-gap|column-gap|padding(-[a-z]+)?|margin(-[a-z]+)?|border-radius|border-[a-z]+-radius)$/;
const norm = (v) => String(v).trim().toLowerCase().replace(/\s+/g, ' ');
const hex6 = (h) => { const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(h); if (!m) return null; const s = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]; return `#${s.toLowerCase()}`; };

// What a token is for, from its name (its path): a property is tied only to tokens of its own kind, never to one that merely has the same
// value (12px is a gap's spacing token, never a radius or a heading size that happens to be 12px).
const KINDS = [
  { kind: 'space', props: /^(gap|row-gap|column-gap|padding(-[a-z]+)?|margin(-[a-z]+)?)$/, path: /^(spacing|space|spaces|gap|gutter|inset|layout)(\.|$)/ },
  { kind: 'radius', props: /(^|-)radius$/, path: /(^|\.)(radius|radii|corner|rounded)(\.|$)/ },
  { kind: 'fontSize', props: /^font-size$/, path: /^(font-?size|fontsize|type-?scale|text|heading|headings|body|display|title)(\.|$)/ },
  { kind: 'lineHeight', props: /^line-height$/, path: /(^|\.)(line-?height|leading)(\.|$)/ },
  { kind: 'letterSpacing', props: /^letter-spacing$/, path: /(^|\.)(letter-?spacing|tracking)(\.|$)/ },
  { kind: 'fontFamily', props: /^font-family$/, path: /^(font|fonts|font-?family|typeface)(\.|$)/ },
];
const kindOfToken = (t) => (t.type === 'fontFamily' ? 'fontFamily' : KINDS.find((k) => k.path.test(t.path))?.kind || null);
const kindOfProp = (p) => KINDS.find((k) => k.props.test(p))?.kind || null;
// the tokens by value: colours by their #rrggbb, other single values by their kind and value (16px, 1.5, a font stack)
export function tokenIndex(tokens = []) {
  const colors = new Map(), values = new Map();
  for (const t of tokens) { const v = norm(t.value); if (!v || v.startsWith('var(') || v.startsWith('{')) continue; const h = hex6(v);
    if (h) { if (!colors.has(h)) colors.set(h, t); continue; } const k = kindOfToken(t); if (k && !/[{}]/.test(v) && !values.has(`${k}|${v}`)) values.set(`${k}|${v}`, t); }
  return { colors, values };
}

// one declaration's value with its raw values that are tokens written as those tokens; and the colours no token has
function fixValue(prop, value, idx, fixed, outside) {
  let out = value.replace(COLOR, (c) => { const h = hex6(c); const t = h && idx.colors.get(h); if (t) { fixed.push(`${c} → var(${t.css})`); return `var(${t.css})`; } outside.add(c); return c; });
  const kind = kindOfProp(prop);
  if (kind && !/var\(/.test(out)) { const v = norm(out).replace(/\s*!important$/, ''); const t = !/\s/.test(v) || kind === 'fontFamily' ? idx.values.get(`${kind}|${v}`) : null;
    if (t) { fixed.push(`${prop}: ${v} → var(${t.css})`); out = out.replace(new RegExp(v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), `var(${t.css})`); } }
  return out;
}
// a stylesheet's declarations rewritten (rules and their @media/@supports kept as written)
export function tokenizeCss(css, tokens) {
  const idx = tokenIndex(tokens); const fixed = [], outside = new Set(); if (!idx.colors.size && !idx.values.size) return { css, fixed, outside: [] };
  const out = String(css).replace(/([\w-]+)\s*:\s*([^;{}]+)(?=[;}])/g, (all, prop, value) => { const p = prop.toLowerCase(); if (!TOKEN_PROPS.test(p) || p.startsWith('--')) return all; return `${prop}: ${fixValue(p, value, idx, fixed, outside)}`; });
  return { css: out, fixed, outside: [...outside] };
}

// a change's ops checked against the pack: its style ops tied to the tokens, and what is left as findings for the designer and the model
export function checkOps(ops, pack, reach = null) {
  const res = { ops, fixed: [], findings: [] }; if (!pack || !Array.isArray(ops)) return res;
  const outside = new Set();
  res.ops = ops.map((o) => { if (o?.op !== 'style' || typeof o.css !== 'string') return o; const t = tokenizeCss(o.css, pack.tokens); res.fixed.push(...t.fixed); t.outside.forEach((c) => outside.add(c)); return t.css === o.css ? o : { ...o, css: t.css }; });
  if (outside.size) res.findings.push(`${outside.size === 1 ? 'A colour' : `${outside.size} colours`} outside the design system's tokens: ${[...outside].slice(0, 4).join(', ')}`);
  // a variant names a look the contract declares, or a look made in Stardust (its class is new by construction)
  if (reach?.level === 'variant' && reach.block && !reach.look) { const c = pack.components?.[reach.block]?.contract; const declared = new Set((c?.looks || []).map((l) => l.class).filter(Boolean));
    const miss = (reach.classes || []).filter((k) => !declared.has(k)); if (c && miss.length) res.findings.push(`${miss.map((k) => `.${k}`).join(' ')} is not a look the ${reach.block} contract declares`); }
  return res;
}

// Generated JavaScript (GENERATION.md C9): it runs in the designer's browser while previewing and goes to the block's module on Save, so it
// may reach only the site's own origin, never evaluates strings, never reaches the page's storage or cookies and loads no other script.
// Answers the reasons it is refused (none: it may run).
const SCRIPT_RULES = [
  [/\beval\s*\(|\bnew\s+Function\s*\(|\bFunction\s*\(\s*['"`]|set(?:Timeout|Interval)\s*\(\s*['"`]/, 'it evaluates a string as code'],
  [/document\s*\.\s*cookie|\b(?:local|session)Storage\b|\bindexedDB\b|\bcaches\s*\./, "it reaches the page's storage or cookies"],
  [/<\s*script\b|\bimport\s*\(|\bimportScripts\s*\(|createElement\s*\(\s*['"`]script/i, 'it loads another script'],
  [/\b(?:fetch|EventSource|WebSocket)\s*\(\s*['"`](?:https?:|wss?:)?\/\/|\.open\s*\(\s*['"`][A-Z]+['"`]\s*,\s*['"`](?:https?:)?\/\/|sendBeacon\s*\(/i, "it reaches beyond the site's own origin"],
  [/\b(?:window|document)\s*\.\s*location\s*(?:=|\.(?:href|assign|replace)\b)|\blocation\s*=\s*/, 'it navigates the page away'],
];
export function scriptFindings(js) { const s = String(js || ''); if (s.length > 20000) return ['it is longer than a behaviour should be (20,000 characters)']; return SCRIPT_RULES.filter(([re]) => re.test(s)).map(([, why]) => why); }

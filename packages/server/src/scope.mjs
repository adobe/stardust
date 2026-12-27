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
// A change kept to its reach by construction (with a block library, a change reaches a block or one of its variants; without
// one, this page only). Whatever selectors the model wrote, every rule of a change at block or variant level is rewritten to name the block, and at
// variant level the variant's classes too: `.cards h3` → `.cards.tagged h3`; a rule that does not name the block goes under it (`.section h2` →
// `.cards.tagged h2`; a leading html, body, main, :root or section is dropped). @media, @supports, @container and @layer are rewritten inside;
// @keyframes, @font-face and other at-rules are kept as they are. A selector that already names the block with those classes is left alone.

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasClass = (compound, c) => new RegExp(`\\.${esc(c)}(?![\\w-])`).test(compound);

// split a selector list on its top-level commas (not inside :is(), :not(), [attr="a,b"] or strings)
function splitTop(s, sep) { const out = []; let depth = 0, q = null, cur = '';
  for (let i = 0; i < s.length; i += 1) { const ch = s[i];
    if (q) { cur += ch; if (ch === '\\') { cur += s[i + 1] || ''; i += 1; } else if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') depth += 1; else if (ch === ')' || ch === ']') depth -= 1;
    if (depth === 0 && sep(ch, s, i)) { out.push(cur); cur = ''; continue; }
    cur += ch; }
  out.push(cur); return out; }

// a complex selector as compounds and the combinators between them: ['main', ' ', '.cards', ' > ', 'h3']
function parts(sel) { const out = []; let depth = 0, q = null, cur = '';
  const push = () => { if (cur) out.push(cur); cur = ''; };
  for (let i = 0; i < sel.length; i += 1) { const ch = sel[i];
    if (q) { cur += ch; if (ch === '\\') { cur += sel[i + 1] || ''; i += 1; } else if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') depth += 1; else if (ch === ')' || ch === ']') depth -= 1;
    if (depth === 0 && /[\s>+~]/.test(ch)) { push(); let comb = ch; while (i + 1 < sel.length && /[\s>+~]/.test(sel[i + 1])) { i += 1; comb += sel[i]; }
      comb = comb.trim() ? ` ${comb.trim()} ` : ' '; if (out.length && !/^\s/.test(out[out.length - 1])) out.push(comb); continue; }
    cur += ch; }
  push(); while (out.length && /^\s/.test(out[out.length - 1])) out.pop(); return out; }

const LEAD = /^(html|body|main|:root|(div)?\.section([.:[][^\s]*)?|\*)$/;

export function scopeSelector(sel, block, classes = []) { const want = [block, ...classes].filter(Boolean); const tag = want.map((c) => `.${c}`).join('');
  return splitTop(sel, (ch) => ch === ',').map((one) => { const s = one.trim(); if (!s) return s; const p = parts(s);
    const at = p.findIndex((c, i) => i % 2 === 0 && hasClass(c, block));
    if (at >= 0) { const miss = classes.filter((c) => !hasClass(p[at], c)); if (miss.length) p[at] = p[at].replace(new RegExp(`\\.${esc(block)}(?![\\w-])`), `.${block}${miss.map((c) => `.${c}`).join('')}`); return p.join(''); }
    // not tied to the block: under it, without what only says "the page"
    let k = 0; while (k < p.length - 1 && LEAD.test(p[k])) k += 2; const rest = p.slice(k).join('');
    if (!rest || LEAD.test(rest)) return tag; return `${tag} ${rest}`; }).join(', '); }

// A selector held to one part of a page (the quick edit, llm.mjs quickTuners): `part` is the part's own selector, `html` the part as it is.
// What the selector says of the part itself or of what is around it becomes the part's selector; what it says inside stays under it. null when
// what it selects is not in the part. (".hero .card h3" on a card → "<the card> h3"; a state, ":hover", stays)
const tagsIn = (html) => [...String(html || '').matchAll(/<([a-z][a-z0-9-]*)((?:\s+[^\s=>]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]*))?)*)\s*\/?>/gi)].map((m) => ({ tag: m[1].toLowerCase(), attrs: m[2], classes: new Set((/\sclass=(?:"([^"]*)"|'([^']*)')/i.exec(m[2])?.slice(1).find((x) => x != null) || '').split(/\s+/).filter(Boolean)), id: /\sid=["']?([^"'\s>]+)/i.exec(m[2])?.[1] || '' }));
const bare = (compound) => compound.replace(/:{1,2}[\w-]+(\((?:[^()]|\([^()]*\))*\))?/g, '').replace(/\[[^\]]*\]/g, '');
const isIt = (compound, el) => { const c = bare(compound); const tag = /^[a-z][a-z0-9-]*/i.exec(c)?.[0]?.toLowerCase(); const names = [...c.matchAll(/([.#])((?:\\.|[\w-])+)/g)]; if (!el || (!tag && !names.length) || c.startsWith('*')) return false;
  return (!tag || tag === el.tag) && names.every(([, k, n]) => (k === '.' ? el.classes.has(n) : el.id === n)); };
export function partSelector(sel, part, html) { const [root, ...inside] = tagsIn(html); if (!root || !part) return null; const own = splitTop(part, (ch) => ch === ',').length > 1 ? `:is(${part})` : part; const out = [];
  for (const one of splitTop(String(sel || ''), (ch) => ch === ',')) { const s = one.trim(); if (!s) continue; if (s === part || (s.startsWith(`${part} `) && !/^\s*[+~]/.test(s.slice(part.length))) || (s.startsWith(part) && /^:/.test(s.slice(part.length)))) { out.push(s); continue; }
    // (from its end: how far up it names things in the part, and the first of them that is the part itself)
    const p = parts(s); let from = p.length + 1; let at = -1; for (let k = p.length - 1; k >= 0; k -= 2) { if (isIt(p[k], root)) at = k; if (!inside.some((el) => isIt(p[k], el))) break; from = k; }
    if (at >= 0 && /[+~]/.test(p[at + 1] || '')) return null; // (what is beside the part is not in it)
    if (at >= 0) { const state = /:{1,2}[\w-].*$/.exec(p[at].replace(/\[[^\]]*\]/g, ''))?.[0] || ''; out.push(`${own}${state}${p.slice(at + 1).join('')}`); } else if (from < p.length) out.push(`${own} ${p.slice(from).join('')}`); else return null; }
  return out.length ? out.join(', ') : null; }

// the rules of a stylesheet's text, rewritten; at-rules with rules inside are opened
export function scopeCss(css, block, classes = []) { if (!block || typeof css !== 'string') return css; let out = '', i = 0;
  const skipWs = () => { while (i < css.length) { if (/\s/.test(css[i])) { out += css[i]; i += 1; } else if (css.startsWith('/*', i)) { const e = css.indexOf('*/', i + 2); const j = e < 0 ? css.length : e + 2; out += css.slice(i, j); i = j; } else break; } };
  const body = (from) => { let depth = 1, j = from, q = null; for (; j < css.length; j += 1) { const ch = css[j]; if (q) { if (ch === '\\') j += 1; else if (ch === q) q = null; continue; } if (ch === '"' || ch === "'") q = ch; else if (ch === '{') depth += 1; else if (ch === '}') { depth -= 1; if (!depth) break; } } return j; };
  while (i < css.length) { skipWs(); if (i >= css.length) break;
    let j = i, q = null; for (; j < css.length; j += 1) { const ch = css[j]; if (q) { if (ch === '\\') j += 1; else if (ch === q) q = null; continue; } if (ch === '"' || ch === "'") q = ch; else if (ch === '{' || ch === ';') break; }
    const prelude = css.slice(i, j); if (j >= css.length) { out += prelude; break; }
    if (css[j] === ';') { out += `${prelude};`; i = j + 1; continue; } // @import, @charset
    const end = body(j + 1); const inner = css.slice(j + 1, end); const p = prelude.trim();
    if (/^@(media|supports|container|layer|document)\b/i.test(p)) out += `${prelude}{${scopeCss(inner, block, classes)}}`;
    else if (p.startsWith('@')) out += `${prelude}{${inner}}`;
    else out += `${scopeSelector(p, block, classes)} {${inner}}`;
    i = end + 1; }
  return out; }

// a change's ops at block or variant level: its styles rewritten; its other ops (words, images) are this page's and kept
export function scopeOps(ops, reach) { if (!Array.isArray(ops) || !reach || !/^(block|variant)$/.test(reach.level) || !reach.block) return ops;
  const classes = reach.level === 'variant' ? (reach.classes || []) : [];
  return ops.map((o) => (o?.op === 'style' && typeof o.css === 'string' ? { ...o, css: scopeCss(o.css, reach.block, classes) } : o)); }

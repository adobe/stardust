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
// Checks on a change a client posts, and on code a write takes from a client, run by both paths (docs/CHECKS.md): the extension's background
// before it sends (and vouches for what passed, browserChecked), and the server, always for what becomes visible to others (the site's
// change list) and for every write it makes, and for everything when no extension checked first. Plain JavaScript, shared.
import { scriptFindings } from './checks.mjs';
import { moduleFindings } from './block.mjs';

// ops a client posts (edit/keep, proposal/tune): an op the server already holds for that change passes as it is
// (Stardust's own inserts, moves and scripts stay in a tuned change); anything else must be one of the three kinds the overlay writes by hand,
// strings only and sized: a style, words in place, an image's attributes. Never a new script, a move, or markup that runs.
const OP_ATTR = /^(src|srcset|alt|title|width|height|sizes|loading)$/; const OP_SEL = (v) => typeof v === 'string' && v.length > 0 && v.length <= 600 && !/[{};<]/.test(v);
// words edited in place are inline text: an allow-list of tags and attributes, read tag by tag (a pattern that looks for what runs is always one
// spelling behind); a link goes to a web address, a path or an anchor; no character references in a value that is an address
const HTML_TAG = /^(a|b|strong|i|em|u|s|small|sub|sup|br|span|mark|code|abbr|cite|q|wbr|time|bdi|bdo)$/; const HTML_URL = /^(https?:\/\/|\/(?!\/)|\.\.?\/|#|mailto:|tel:)[^\s"'<>`\\&\u0000-\u001f]*$/;
export function cleanHtml(html) { if (typeof html !== 'string' || html.length > 20000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(html)) return false; let rest = html;
  rest = rest.replace(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z_][\w:-]*(?:\s*=\s*"[^"<>]*")?)*)\s*(\/?)>/g, (m, close, name, attrs) => { if (!HTML_TAG.test(name.toLowerCase())) return m; if (close) return attrs ? m : '';
    for (const a of attrs.matchAll(/\s+([a-zA-Z_][\w:-]*)(?:\s*=\s*"([^"<>]*)")?/g)) { const k = a[1].toLowerCase(), v = a[2] ?? ''; if (k === 'href') { if (name.toLowerCase() !== 'a' || !HTML_URL.test(v.replace(/&amp;/g, 'A'))) return m; } else if (k === 'style') { if (/url\s*\(|expression|@|\\|javascript|behavior|binding/i.test(v)) return m; } else if (!/^(class|id|title|target|rel|lang|dir|role|datetime|tabindex|itemprop|hreflang|download|name|aria-[\w-]+|data-[\w-]+|daa-[\w-]+)$/.test(k)) return m; }
    return ''; });
  return !/[<>]/.test(rest); } // every tag was one of ours, whole and well formed: nothing else with an angle bracket is left
const CSS_AT = /^(media|supports|keyframes|-webkit-keyframes|container|layer|font-face|property|starting-style|scope)$/;
export function cleanCss(css) { if (typeof css !== 'string' || css.length > 120000 || /<\/?\s*(style|script)|expression\s*\(|javascript\s*:|behavior\s*:|-moz-binding/i.test(css)) return false; const bare = css.replace(/\/\*[\s\S]*?\*\//g, ''); for (const m of bare.matchAll(/@([^\s{;(]*)/g)) if (!CSS_AT.test(m[1].toLowerCase())) return false; return true; } // every at-rule is one of the layout ones, spelled plainly (no import, no escapes)
const OP_URL = (v) => /^(https?:\/\/|\/(?!\/)|\.\.?\/)[^\s"'<>`\\\u0000-\u001f]*$/.test(v);
// A repair of a change that was only CSS presses nothing: a click it adds is there for the check to look at a slide or a tab, and would press
// again wherever the change is written. A repair that is only clicks keeps them (the click is then the change)
export function withoutLookClicks(first, ops) {
  const click = (o) => o?.op === 'click';
  if (!Array.isArray(ops) || !first?.length || !first.every((o) => o?.op === 'style') || ops.every(click)) return ops;
  return ops.filter((o) => !click(o));
}
export function cleanOps(raw, held = [], max = 200) { if (!Array.isArray(raw)) return { ops: [] }; if (raw.length > max) return { error: 'the change has too many parts to keep' }; const have = new Set((Array.isArray(held) ? held : []).map((o) => JSON.stringify(o))); const ops = []; let size = 0;
  for (const o of raw) { if (!o || typeof o !== 'object') return { error: 'the change has a part that is not an op' }; const js = JSON.stringify(o); size += js.length; if (size > 400000) return { error: 'the change is too large to keep' };
    if (have.has(js)) { ops.push(o); continue; }
    if (o.op === 'style') { if (!cleanCss(o.css)) return { error: 'the style of the change cannot be kept' }; ops.push({ op: 'style', css: o.css }); continue; }
    if (o.op === 'content') { if (!OP_SEL(o.target) || !cleanHtml(o.html)) return { error: 'the words of the change cannot be kept' }; ops.push({ op: 'content', target: o.target, html: o.html }); continue; }
    // an image's attributes: the target is a picture's part by its selector (never a frame, a script or an embed), an address is a web address or a path
    if (o.op === 'attr') { const set = o.set && typeof o.set === 'object' ? o.set : {}; const rm = Array.isArray(o.remove) ? o.remove : []; const val = (k, v) => typeof v === 'string' && v.length <= 2000 && (k === 'src' ? OP_URL(v) : k === 'srcset' ? v.split(',').every((c) => OP_URL(c.trim().split(/\s+/)[0] || '') && /^[\w.]*$/.test(c.trim().split(/\s+/).slice(1).join(''))) : !/[<>"`\\\u0000-\u001f]/.test(v));
      if (!OP_SEL(o.target) || /(^|[^\w-])(i?frame|embed|object|script|link|meta|base|form|input|a)($|[^\w-])/i.test(o.target.replace(/[.#][\w-]+|\[[^\]]*\]/g, ' ')) || !Object.entries(set).every(([k, v]) => OP_ATTR.test(k) && val(k, v)) || !rm.every((k) => typeof k === 'string' && OP_ATTR.test(k))) return { error: 'the image of the change cannot be kept' };
      ops.push({ op: 'attr', target: o.target, set, ...(rm.length ? { remove: rm } : {}) }); continue; }
    return { error: `a ${String(o.op).slice(0, 20)} cannot be kept from the page` }; }
  return { ops }; }

// a CSS that runs or loads something (a script, an expression, a binding, an import): never written into a site's code
export const cssRuns = (css) => /<\/?\s*(style|script)|expression\s*\(|javascript\s*:|behavior\s*:|-moz-binding|@import\b/i.test(String(css || ''));
// The code a write takes from a client (a set's or a new page's new blocks and looks, as the overlay holds them): a block's module that would
// not run as one (block.mjs), a look's or a block's CSS that runs something, a look's script the behaviour rules refuse. [] when it may be written
export function codeFindings({ blocks = [], looks = [], revisions = [] } = {}) { const out = [];
  for (const r of Array.isArray(revisions) ? revisions.slice(0, 12) : []) { const n = `the revision of ${String(r?.block || 'a block').slice(0, 60)}`; if (typeof r?.css === 'string' && cssRuns(r.css)) out.push(`${n}: its CSS runs or loads something`);
    // its behaviour: the kinds a block's module replays, a script the behaviour rules accept, markup that does not run
    for (const o of Array.isArray(r?.ops) ? r.ops.slice(0, 200) : []) { if (!['insert', 'move', 'wrap', 'attr', 'click', 'script'].includes(o?.op)) { out.push(`${n}: a ${String(o?.op || 'change').slice(0, 20)} cannot be written into the block's code`); continue; }
      if (o.op === 'script') for (const w of scriptFindings(o.js)) out.push(`${n}: its behaviour ${w}`);
      if (['html', 'target', 'parent', 'into'].some((k) => typeof o[k] === 'string' && /<script\b|\son[a-z]+\s*=|javascript:/i.test(o[k]))) out.push(`${n}: markup that runs`);
      if (o.op === 'attr' && Object.keys(o.set || {}).some((k) => /^on/i.test(k))) out.push(`${n}: an event handler set as an attribute`); } }
  for (const b of Array.isArray(blocks) ? blocks.slice(0, 12) : []) { if (!b || typeof b !== 'object') continue; const n = String(b.name || 'a new block').slice(0, 60);
    if (typeof b.js === 'string' && b.js.trim()) for (const w of moduleFindings(b.js)) out.push(`the block ${n}'s module: ${w}`);
    if (typeof b.css === 'string' && cssRuns(b.css)) out.push(`the block ${n}'s CSS runs or loads something`); }
  for (const l of Array.isArray(looks) ? looks.slice(0, 12) : []) { if (!l || typeof l !== 'object') continue; const n = `${String(l.class || 'a look').slice(0, 60)} of ${String(l.block || 'a block').slice(0, 60)}`;
    if (typeof l.css === 'string' && cssRuns(l.css)) out.push(`the ${n} look's CSS runs or loads something`);
    if (typeof l.js === 'string' && l.js.trim()) for (const w of scriptFindings(l.js)) out.push(`the ${n} look's script: ${w}`); }
  return out; }

// The server knows a request came checked from the extension's background: the background adds x-sl-checked: 1 after running these checks on
// the body it sends (a page cannot add it through the bridge), and its requests come from the extension's origin, which a page in a browser
// cannot claim. Anything else could say so (a script outside a browser), so the server skips its own check only on what is the caller's
// alone (a change kept in their own thread), never on what others see or the server writes.
export const browserChecked = (req) => req?.checked === true && /^chrome-extension:\/\/[a-p]{32}$/.test(String(req?.from || ''));
// a check's time, kept on the request's context (ctx.checks: { name, ms }), for the server's log (what the browser move saves, BROWSER.md step 7)
export function timed(ctx, name, fn) { const t0 = performance.now(); try { return fn(); } finally { if (ctx) (ctx.checks ||= []).push({ name, ms: Math.round((performance.now() - t0) * 1000) / 1000 }); } }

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
// before it sends (so a person hears at once), and the server, always, for every change it keeps and every write it makes: what a request
// says of a check made elsewhere skips nothing here. Plain JavaScript, shared.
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
    for (const a of attrs.matchAll(/\s+([a-zA-Z_][\w:-]*)(?:\s*=\s*"([^"<>]*)")?/g)) { const k = a[1].toLowerCase(), v = a[2] ?? ''; if (k === 'href') { if (name.toLowerCase() !== 'a' || !HTML_URL.test(v.replace(/&amp;/g, 'A'))) return m; } else if (k === 'style') { if (/url\s*\(|expression|@|\\|javascript|(?<![\w-])behavior\s*:|binding/i.test(v)) return m; } else if (!/^(class|id|title|target|rel|lang|dir|role|datetime|tabindex|itemprop|hreflang|download|name|aria-[\w-]+|data-[\w-]+|daa-[\w-]+)$/.test(k)) return m; }
    return ''; });
  return !/[<>]/.test(rest); } // every tag was one of ours, whole and well formed: nothing else with an angle bracket is left
// (behavior: the old property by that name only, not the end of scroll-behavior or overscroll-behavior)
const CSS_AT = /^(media|supports|keyframes|-webkit-keyframes|container|layer|font-face|property|starting-style|scope)$/;
export function cleanCss(css) { if (typeof css !== 'string' || css.length > 120000 || cssRuns(css)) return false; const bare = cutSpans(css, '/*', '*/'); for (const m of bare.matchAll(/@([^\s{;(]*)/g)) if (!CSS_AT.test(m[1].toLowerCase())) return false; return true; } // every at-rule is one of the layout ones, spelled plainly (no escapes), and nothing in it runs or loads another sheet however it is read (cssRuns: an import behind a string or a comment too)
// a link on the way to a picture (a > img, a picture img): the picture inside it is the target, never the link itself
const VIA_LINK = /(^|[\s>])a(?![\w-])\s*(?::nth-(?:of-type|child)\(\d+\)\s*)?(?=>\s*[a-zA-Z]|(?<=\s)[a-zA-Z])/g;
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
      if (!OP_SEL(o.target) || /(^|[^\w-])(i?frame|embed|object|script|link|meta|base|form|input|a)($|[^\w-])/i.test(o.target.replace(/[.#][\w-]+|\[[^\]]*\]/g, ' ').replace(VIA_LINK, '$1')) || !Object.entries(set).every(([k, v]) => OP_ATTR.test(k) && val(k, v)) || !rm.every((k) => typeof k === 'string' && OP_ATTR.test(k))) return { error: 'the image of the change cannot be kept' };
      ops.push({ op: 'attr', target: o.target, set, ...(rm.length ? { remove: rm } : {}) }); continue; }
    return { error: `a ${String(o.op).slice(0, 20)} cannot be kept from the page` }; }
  return { ops }; }

// Markup a change brings into a page (what an insert, a wrap or a placed block adds, an element's words, an icon redrawn), whoever wrote it:
// read tag by tag as cleanHtml reads inline text, against a wider list (a layout's own tags, a picture, a list, a table, a field, an icon's
// SVG), each attribute by its name, an address held to a web address, a path or an anchor (it must begin as one as written, so no character
// reference can spell another scheme). Nothing that runs or loads by itself is on the list (a script, a frame, an embed, a form, a style
// sheet, a handler, an animation of an attribute). '' when it may be kept, else what stands in the way, in a few words
const MK_TAG = /^(a|abbr|address|article|aside|audio|b|bdi|bdo|blockquote|br|button|caption|cite|code|col|colgroup|dd|del|details|dfn|div|dl|dt|em|fieldset|figcaption|figure|footer|h[1-6]|header|hgroup|hr|i|img|input|ins|kbd|label|legend|li|main|mark|nav|ol|optgroup|option|p|picture|pre|q|s|samp|section|select|small|source|span|strong|sub|summary|sup|table|tbody|td|tfoot|th|thead|time|tr|track|u|ul|var|video|wbr|svg|g|path|circle|ellipse|rect|line|polyline|polygon|defs|lineargradient|radialgradient|stop|clippath|mask|symbol|use|text|tspan|title|desc)$/;
const MK_ATTR = /^(class|id|title|lang|dir|role|tabindex|hidden|style|alt|src|srcset|sizes|width|height|loading|decoding|fetchpriority|href|target|rel|download|hreflang|type|name|value|placeholder|for|colspan|rowspan|scope|headers|span|start|reversed|datetime|open|controls|autoplay|muted|loop|playsinline|preload|poster|media|disabled|checked|selected|readonly|required|multiple|min|max|step|maxlength|minlength|rows|cols|autocomplete|label|draggable|inert|translate|itemprop|itemscope|itemtype|viewbox|xmlns|xmlns:xlink|xlink:href|version|d|fill|stroke|opacity|transform|x|y|x1|y1|x2|y2|cx|cy|r|rx|ry|dx|dy|points|offset|pathlength|focusable|preserveaspectratio|gradientunits|gradienttransform|spreadmethod|clip-path|clip-rule|fill-rule|fill-opacity|mask|stop-color|stop-opacity|stroke-[a-z]+|text-anchor|dominant-baseline|vector-effect|font-(?:size|family|weight|style)|letter-spacing|aria-[\w-]+|data-[\w-]+|daa-[\w-]+)$/;
const MK_ADDR = /^(https?:\/\/|\/(?!\/)|\.\.?\/|#|\?|[a-zA-Z0-9_.~%-]+(?=$|[/?#]))[^\s"'<>`\\\u0000-\u001f]*$/; const MK_PIC = /^data:image\/(png|jpeg|gif|webp|avif);base64,[A-Za-z0-9+/=]*$/;
const NO_ADDR = 'an address that is not a web address, a path or an anchor';
// An icon's own tags and attributes beside those above, as a drawing tool exports them (a shadow's filter, a pattern with its picture, a marker,
// a style sheet of its own): for an icon an add-on brings, never for markup the model wrote. Nothing of it loads from elsewhere: a picture
// inside the icon is the picture itself (data:), url() names a part of the icon only, its style sheet goes through cleanCss
const IC_TAG = /^(style|filter|fe(?!image)[a-z]+|pattern|marker|image)$/;
const IC_ATTR = /^(filter|filterunits|primitiveunits|color-interpolation-filters|flood-color|flood-opacity|in|in2|result|values|stddeviation|operator|mode|k[1-4]|radius|scale|edgemode|patternunits|patterncontentunits|patterntransform|maskunits|maskcontentunits|mask-type|clippathunits|markerwidth|markerheight|markerunits|refx|refy|orient|marker-(?:start|mid|end)|color|display|visibility|overflow|paint-order|shape-rendering|image-rendering|xml:space|enable-background)$/;
const IC_ELSEWHERE = /url\s*\(\s*["']?(?!#)/i;
// A document of sections (a new page, a variant of a page, a page migrated, a design's example page: default content and blocks as an author
// writes them, between an empty header and footer) is read by the same reader with a second list, as narrow as such a document needs: the
// fragment's tags and the document's own frame (body); no style attribute; an address read as a browser reads it (white space and control
// characters out, after its character references are read up to its first slash, question mark or hash: &amp; and a numbered one, which a
// browser reads the same everywhere, any other refused, and one that spells white space or a control character too; then its scheme: none, which
// is a path of the site, or http and https, and for a link the schemes that write, call or open another app: the scheme is read whole and
// exactly, so no reference can spell another); a picture attached to a new page by its number (attachment:N). An icon's part still points
// inside its own drawing only (#…): one drawn from another file is put into the page with the links that file holds, which no reader here
// sees. Never a head, a meta, a link, a script, a style sheet, a frame or a comment: a document of sections holds none
const DOC_TAG = /^body$/; const DOC_LINK = /^(https?|mailto|tel|sms|whatsapp|skype|webcal|callto|ftp|geo|facetime|maps):$/i; const DOC_LOAD = /^https?:$/i; const DOC_PIC = /^attachment:\d{1,4}$/;
// (the references are read on the address as it is written, and white space is taken out only after: a browser reads them in that order,
// so a numbered reference ends where a space or a tab stands, and spells what it spells up to there)
const docAddr = (v, schemes) => { const head = /^(?:[^/?#&]|&#?)*/.exec(v)[0]; let odd = false;
  const read = head.replace(/&(?:amp;|#(?:(\d{1,8})|[xX]([0-9a-fA-F]{1,8}));?)?/g, (m, d, h) => { if (m === '&amp;') return '&'; const n = d ? parseInt(d, 10) : h ? parseInt(h, 16) : -1; if (n <= 0x20) odd = true; return n > 0x20 && n < 0x80 ? String.fromCharCode(n) : '\ufffd'; }).replace(/[\u0000-\u0020]+/g, '');
  const c = read.indexOf(':'); return !odd && (c < 0 || schemes.test(read.slice(0, c + 1))); };
const SET_REF = /&(?!amp;|#0*38;|#[xX]0*26;)(?:#|[a-zA-Z][a-zA-Z0-9]*;)/;
// one attribute of a tag, by its name and its value ('' : it may be kept)
export function attrFinding(tag, name, value, icon = false, doc = false) { const k = String(name).toLowerCase(), v = typeof value === 'string' ? value : null; if ((!MK_ATTR.test(k) && !(icon && IC_ATTR.test(k))) || (doc && k === 'style')) return `the attribute ${k.slice(0, 30)}`; if (v == null || v.length > 200000 || /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v)) return `a value of ${k} that is not plain text`;
  const src = (u) => (doc ? docAddr(u, DOC_LOAD) || (tag === 'img' && DOC_PIC.test(u)) : MK_ADDR.test(u)) || MK_PIC.test(u);
  if (icon && IC_ELSEWHERE.test(v)) return 'an address outside the icon'; if (icon && tag === 'image' && (k === 'href' || k === 'xlink:href')) return MK_PIC.test(v) ? '' : 'a picture that is not held in the icon itself';
  if (k === 'href') return v === '' || (tag === 'a' ? (doc ? docAddr(v, DOC_LINK) : MK_ADDR.test(v) || /^(mailto:|tel:)[^\s"'<>`\\&\u0000-\u001f]*$/.test(v)) : /^#[\w.:-]*$/.test(v)) ? '' : NO_ADDR; // (a link goes anywhere on the web; an icon's part points inside its own drawing)
  if (k === 'xlink:href') return /^#[\w.:-]*$/.test(v) ? '' : NO_ADDR;
  if (k === 'src' || k === 'poster') return v === '' || src(v) ? '' : NO_ADDR;
  // (a srcset is split at its commas and spaces as written, and a browser splits it after reading its references: so one with a
  // reference that spells anything but & is not taken; a site's own pictures write & as &amp;, &#38; or &#x26;)
  if (k === 'srcset') return !SET_REF.test(v) && v.split(',').every((c) => { const [u, ...d] = c.trim().split(/\s+/); return src(u || '') && /^[\w.]*$/.test(d.join('')); }) ? '' : NO_ADDR;
  if (k === 'style') return /expression|javascript|(?<![\w-])behavior\s*:|binding|[@\\]/i.test(v) ? 'a style attribute that runs or loads something' : '';
  return ''; }
export function markupFinding(html, max = 120000, icon = false, doc = false) { if (typeof html !== 'string') return 'markup that is not text'; if (html.length > max) return 'markup that is too long to keep'; if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(html)) return 'markup with control characters'; let why = '';
  const rest = html.replace(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z_:][\w:.-]*(?:\s*=\s*(?:"[^"<>]*"|'[^'<>]*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/g, (m, close, name, attrs) => { const tag = name.toLowerCase(); if (!MK_TAG.test(tag) && !(icon && IC_TAG.test(tag)) && !(doc && DOC_TAG.test(tag))) return m; if (close) return attrs ? m : '';
    for (const a of attrs.matchAll(/\s+([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)'|([^\s"'=<>`]+)))?/g)) { const no = attrFinding(tag, a[1], a[2] ?? a[3] ?? a[4] ?? '', icon, doc); if (no) { why ||= `${no} on <${tag}>`; return m; } }
    return ''; });
  if (why) return why; const left = /<\s*\/?\s*([a-zA-Z][\w:-]*)?/.exec(rest);
  // (an icon's style sheets: each plain CSS between its two tags, read as a style is, with no address but a part of the icon and no font to load)
  if (!left && icon) { const sheets = [...html.matchAll(/<style\b[^>]*>([^<]*)<\/style\s*>/gi)]; if (sheets.length !== (html.match(/<style\b/gi) || []).length || !sheets.every((m) => cleanCss(m[1]) && !IC_ELSEWHERE.test(m[1]) && !/@font-face/i.test(m[1]))) return 'a style sheet in the icon that loads something, or is not plain CSS'; }
  if (!left) return ''; // every tag was one of the list, whole and well formed: no other angle bracket opens anything
  return left[1] && !MK_TAG.test(left[1].toLowerCase()) && !(icon && IC_TAG.test(left[1].toLowerCase())) && !(doc && DOC_TAG.test(left[1].toLowerCase())) ? `a <${left[1].toLowerCase().slice(0, 24)}> tag` : 'markup that is not well formed (a tag not closed, a comment, a value with an angle bracket)'; }
// a document of sections read: '' when it may be kept, handed to a page, saved or pushed, else what stands in the way
export const docFinding = (html, max = 400000) => markupFinding(html, max, false, true);
// Stretches of a text taken out, each read once: from every opening mark to the closing mark after it (comments); an element with all it
// holds, by its name (the first closing tag of that name after it; a name with none left is not looked for again). What has no end is left
// where it is, for the reader
export const cutSpans = (s, open, close) => { let out = '', at = 0; for (;;) { const i = s.indexOf(open, at); const j = i < 0 ? -1 : s.indexOf(close, i + open.length); if (j < 0) break; out += s.slice(at, i); at = j + close.length; } return at ? out + s.slice(at) : s; };
export function cutWhole(s, names = 'script|style|iframe|object|embed|template|noscript', said = null) { const open = new RegExp(`<(${names})\\b`, 'gi'); const none = new Set(); let out = '', at = 0;
  for (let m; (m = open.exec(s));) { const n = m[1].toLowerCase(); if (none.has(n)) continue; const end = new RegExp(`</${n}\\s*>`, 'gi'); end.lastIndex = open.lastIndex; const e = end.exec(s); if (!e) { none.add(n); continue; } out += s.slice(at, m.index); at = e.index + e[0].length; open.lastIndex = at; said?.(n); }
  return at ? out + s.slice(at) : s; }
// A document mended before it is read, so that one stray tag does not cost the whole of it: a control character the reader refuses
// becomes a space; its comments, and what runs or draws from elsewhere with all it holds (a script, a style sheet, a frame, an object, an
// embed, a template, a noscript), are taken out; then, tag by tag, a tag that is not on the document's list is taken out (its words stay),
// an attribute that is not is taken off its tag, a tag that cannot be read as one is taken out whole, and an angle bracket that opens none
// is written as text (&lt;); a < or a > inside a quoted value is written &lt; or &gt;, and the tag stays a tag. A tag with nothing to take
// off stays exactly as written. Each step reads the text once. Taking a piece out can put another together, so what this answers is still
// read by docFinding, which has the last word. { html, out: what was taken out, in a few words }: each of the above is said there, but the
// bracket written as text, the two written inside a value, and a document type
const DOC_TAGS = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z_:][\w:.-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>|<[a-zA-Z/!?][^<>]*>|</g;
const DOC_ATTRS = /\s+([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const DOC_CTRL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/; const asText = (x) => x.replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function docMended(html) { const out = new Set(); const note = (x) => { if (out.size < 12) out.add(x); }; let s = String(html ?? '');
  if (DOC_CTRL.test(s)) { note('a control character'); s = s.replace(new RegExp(DOC_CTRL, 'g'), ' '); }
  { const t = cutSpans(s, '<!--', '-->'); if (t.length !== s.length) { note('a comment'); s = t; } }
  s = cutWhole(s, undefined, (n) => note(`a <${n}> with what it holds`)).replace(DOC_TAGS, (m, close, name, attrs, self) => {
    if (name == null) { if (m.length === 1) return '&lt;'; if (!/^<[!?]/.test(m)) note('a tag that cannot be read as one'); return ''; }
    const tag = name.toLowerCase(); if (!MK_TAG.test(tag) && !DOC_TAG.test(tag)) { note(`a <${tag.slice(0, 24)}> tag`); return ''; } if (close) return attrs ? `</${name}>` : m;
    let kept = '', same = !/[<>]/.test(attrs); for (const a of attrs.matchAll(DOC_ATTRS)) { const no = attrFinding(tag, a[1], asText(a[2] ?? a[3] ?? a[4] ?? ''), false, true); if (no) { same = false; note(`${no} on <${tag}>`); } else kept += asText(a[0]); }
    return same ? m : `<${name}${kept}${self ? ' /' : ''}>`; });
  return { html: s, out: [...out] }; }
// A document kept earlier, on its way out (handed to a page, or sent back to be saved): as it is, byte for byte, when the reader passes
// it; else mended, when the reader passes the mended one ({ html, out: what the mending took out }); else as it is, with what the reader
// still found ({ html, out: [], error }). What was read is remembered by its text for a while, so a document handed out again and again
// (a page's threads are asked for every few seconds while a run goes on) is read once
const KEPT = new Map(); let keptSize = 0;
export function docKept(html, max = 400000) { if (typeof html !== 'string') return { html, out: [] }; const had = KEPT.get(html); if (had) return had; let r;
  if (!docFinding(html, max)) r = { html, out: [] }; else { const m = docMended(html); const no = docFinding(m.html, max); r = no ? { html, out: [], error: no } : m; }
  if (html.length <= 200000) { while (KEPT.size && keptSize + html.length > 2e6) { const k = KEPT.keys().next().value; keptSize -= k.length; KEPT.delete(k); } KEPT.set(html, r); keptSize += html.length; }
  return r; }
// One part of a change, whoever wrote it, by its kind: a style by cleanCss, a script by the rules for generated scripts, markup by markupFinding,
// an attribute by its name and value, a selector as text (icon: an element's contents read with the list for an icon). '' when the part may be
// kept, else why not, as a phrase
export function opFinding(o, icon = false) { if (!o || typeof o !== 'object') return 'a part that is not an op'; const kind = `${/^[aeiou]/i.test(String(o.op)) ? 'an' : 'a'} ${String(o.op || 'part').slice(0, 20)}`;
  if (!['target', 'parent', 'into'].every((k) => o[k] == null || (typeof o[k] === 'string' && o[k].length <= 2000 && !o[k].includes('<')))) return `${kind} whose selector is not one`;
  if (o.op === 'style') return cleanCss(o.css) ? '' : 'a style that runs or loads something (a script, an expression, a binding, an import)';
  if (o.op === 'script') { const w = scriptFindings(o.js); return w.length ? `a script (${w.join('; ')})` : ''; }
  if (o.op === 'insert' || o.op === 'wrap' || o.op === 'block' || o.op === 'content') { if (o.text != null && typeof o.text !== 'string') return `${kind} whose words are not text`; if (o.viewBox != null && !/^[\d\s.,-]{0,80}$/.test(String(o.viewBox))) return `${kind} whose view box is not numbers`; const w = o.html == null ? '' : icon ? markupFinding(o.html, 200000, true) : markupFinding(o.html); return w ? `${kind} with ${w}` : ''; }
  if (o.op === 'attr') { const set = o.set == null ? {} : o.set; if (typeof set !== 'object' || Array.isArray(set) || (o.remove != null && !Array.isArray(o.remove))) return 'an attr that sets nothing readable';
    for (const [k, v] of Object.entries(set)) { const no = attrFinding('a', k, v); if (no) return `an attr with ${no}`; } for (const k of o.remove || []) if (typeof k !== 'string' || !MK_ATTR.test(k.toLowerCase())) return `an attr that removes ${String(k).slice(0, 30)}`; return ''; }
  if (o.op === 'move' || o.op === 'click') return '';
  return `${kind} (not a kind of change)`; }
// What the model wrote as a change, on every path it comes by (the engine's tools, a single call's answer, a prepared answer), before any of
// it is kept or enters a site's list: each part by opFinding. Answers the parts that may be kept and, for the others, why not (left: phrases
// for a sentence to the model or to the person)
export function modelOps(raw) { const ops = [], left = []; for (const o of Array.isArray(raw) ? raw.slice(0, 400) : []) { const no = opFinding(o); if (no) left.push(no); else ops.push(o); } return { ops, left: [...new Set(left)] }; }
// The parts an add-on keeps for a person (a stretch of work in Figma), held to what the add-on writes: a mark on an element (data-slp, by any
// selector: the one thing it sets on an element that is not marked yet); on its marked parts ([data-slp="…"], the picture or the sources in
// one) a link's address, a picture's address and fit, its old sources taken off; a marked part's words by their place or its icon; a move of
// a marked part into a marked part; a style. Each read as opFinding reads it. A part the page already holds passes as it is; never a new
// script, a click, or markup put in beside the page's own
const SLP = '\\[data-slp="[\\w-]{1,80}"\\]'; const SLP_PART = new RegExp(`^${SLP}$`); const SLP_IN = new RegExp(`^(?:${SLP}(?: img| > source)?|picture:has\\(> ${SLP}\\) > source)$`);
function addonFinding(o) { const part = (v) => typeof v === 'string' && SLP_PART.test(v);
  if (o.op === 'attr') { const set = o.set && typeof o.set === 'object' && !Array.isArray(o.set) ? o.set : {}; const rm = Array.isArray(o.remove) ? o.remove : [];
    if (typeof o.target !== 'string' || !SLP_IN.test(o.target)) return Object.keys(set).every((k) => k === 'data-slp') && /^[\w-]{1,80}$/.test(String(set['data-slp'] ?? '')) && !rm.length ? '' : 'an attr that sets more than its mark on an element that is not one of its marked parts';
    if (!Object.entries(set).every(([k, v]) => /^(href|src|srcset|data-slp)$/.test(k) || (k === 'style' && /^object-fit: [a-z-]{0,20} !important$/.test(String(v)))) || !rm.every((k) => k === 'srcset')) return 'an attr the add-on does not write on a marked part'; }
  if (o.op === 'content' && !part(o.target)) return 'a content of an element that is not one of its marked parts';
  if (o.op === 'move' && !(part(o.target) && part(o.parent) && /^(beforeend|afterbegin|beforebegin|afterend)$/.test(o.position ?? 'beforeend'))) return 'a move of an element that is not one of its marked parts';
  return opFinding(o, o.op === 'content' && o.index == null); } // (an element's contents kept by an add-on are an icon's)
export function addonOps(raw, held = [], max = 400) { if (!Array.isArray(raw)) return { ops: [] }; if (raw.length > max) return { error: 'the change has too many parts to keep' }; const have = new Set((Array.isArray(held) ? held : []).map((o) => JSON.stringify(o))); let size = 0;
  for (const o of raw) { if (!o || typeof o !== 'object') return { error: 'the change has a part that is not an op' }; const js = JSON.stringify(o); size += js.length; if (size > 400000) return { error: 'the change is too large to keep' }; if (have.has(js)) continue;
    if (!['style', 'attr', 'content', 'move'].includes(o.op)) return { error: `a ${String(o.op).slice(0, 20)} cannot be kept from the page` }; const no = addonFinding(o); if (no) return { error: `the change cannot be kept: ${no}` }; }
  return { ops: raw }; }

// a CSS that runs or loads something (a script, an expression, a binding, an import of another sheet): never written into a site's code.
// Read as a browser reads it before it is judged: as written, with its escapes decoded (\69, \000069 and the white space after it, \i: an
// escape spells any letter of a name), and once more with its comments taken out. One of the three readings showing it is enough, so a
// comment or a string that hides a rule from one reading does not hide it. Any other at-rule passes (a site's own CSS has @page,
// @counter-style, @font-face, @namespace): only what loads another sheet or runs is refused
const CSS_RUNS = /<\/?\s*(style|script)|expression\s*\(|javascript\s*:|(?<![\w-])behavior\s*:|-moz-binding|@import\b/i;
export const cssText = (css) => String(css ?? '').replace(/\\(?:([0-9a-fA-F]{1,6})(?:\r\n|[ \t\n\r\f])?|(\r\n|[\n\r\f])|([\s\S]))/g, (m, hex, nl, ch) => { if (!hex) return nl ? '' : ch; const n = parseInt(hex, 16); return n === 0 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff) ? '\ufffd' : String.fromCodePoint(n); });
export const cssRuns = (css) => { const raw = String(css || ''); if (CSS_RUNS.test(raw)) return true; const read = raw.includes('\\') ? cssText(raw) : raw; return (read !== raw && CSS_RUNS.test(read)) || (read.includes('/*') && CSS_RUNS.test(cutSpans(read, '/*', '*/'))); };
// The code a write takes from a client (a set's or a new page's new blocks and looks, as the overlay holds them): a block's module that would
// not run as one (block.mjs), a look's or a block's CSS that runs something, a look's script the behaviour rules refuse. [] when it may be written
export function codeFindings({ blocks = [], looks = [], revisions = [] } = {}) { const out = [];
  for (const r of Array.isArray(revisions) ? revisions.slice(0, 12) : []) { const n = `the revision of ${String(r?.block || 'a block').slice(0, 60)}`; if (typeof r?.css === 'string' && cssRuns(r.css)) out.push(`${n}: its CSS runs or loads something`);
    // its behaviour: the kinds a block's module replays, a script the behaviour rules accept, markup that does not run
    for (const o of Array.isArray(r?.ops) ? r.ops.slice(0, 200) : []) { if (!['insert', 'move', 'wrap', 'attr', 'click', 'script'].includes(o?.op)) { out.push(`${n}: a ${String(o?.op || 'change').slice(0, 20)} cannot be written into the block's code`); continue; }
      if (o.op === 'script') for (const w of scriptFindings(o.js)) out.push(`${n}: its behaviour ${w}`);
      const seen = out.length; if (['html', 'target', 'parent', 'into'].some((k) => typeof o[k] === 'string' && /<script\b|\son[a-z]+\s*=|javascript:/i.test(o[k]))) out.push(`${n}: markup that runs`);
      if (o.op === 'attr' && Object.keys(o.set || {}).some((k) => /^on/i.test(k))) out.push(`${n}: an event handler set as an attribute`);
      // the two patterns above go by spellings: the part is read tag by tag and attribute by attribute too (opFinding), which has the last word
      if (out.length === seen && o.op !== 'script') { const no = opFinding(o); if (no) out.push(`${n}: ${no}`); } } }
  for (const b of Array.isArray(blocks) ? blocks.slice(0, 12) : []) { if (!b || typeof b !== 'object') continue; const n = String(b.name || 'a new block').slice(0, 60);
    if (typeof b.js === 'string' && b.js.trim()) for (const w of moduleFindings(b.js)) out.push(`the block ${n}'s module: ${w}`);
    if (typeof b.css === 'string' && cssRuns(b.css)) out.push(`the block ${n}'s CSS runs or loads something`); }
  for (const l of Array.isArray(looks) ? looks.slice(0, 12) : []) { if (!l || typeof l !== 'object') continue; const n = `${String(l.class || 'a look').slice(0, 60)} of ${String(l.block || 'a block').slice(0, 60)}`;
    if (typeof l.css === 'string' && cssRuns(l.css)) out.push(`the ${n} look's CSS runs or loads something`);
    if (typeof l.js === 'string' && l.js.trim()) for (const w of scriptFindings(l.js)) out.push(`the ${n} look's script: ${w}`); }
  return out; }

// A request that says the extension's background checked it: the background adds x-sl-checked: 1 after running these checks on the body it
// sends, and its requests come from the extension's origin. A script outside a browser can send both, so this is read for the log only: the
// server makes its own check of every change, whatever this answers.
export const browserChecked = (req) => req?.checked === true && /^chrome-extension:\/\/[a-p]{32}$/.test(String(req?.from || ''));
// a check's time, kept on the request's context (ctx.checks: { name, ms }), for the server's log (what the browser move saves, BROWSER.md step 7)
export function timed(ctx, name, fn) { const t0 = performance.now(); try { return fn(); } finally { if (ctx) (ctx.checks ||= []).push({ name, ms: Math.round((performance.now() - t0) * 1000) / 1000 }); } }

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
// A new block (GENERATION.md C5 make_block): what the agent wrote, checked in code before it becomes a change. A block is named by purpose; its
// files are the site's convention (blocks/<name>/<name>.css and .js), its contract the design system's (design/components/<name>.json and its
// reference document, which says Stardust made it), and its sample content the rows an author would write, which the canvas draws.
import { scriptFindings } from './checks.mjs';
import { markupFinding } from './change-checks.mjs';
import { scopeCss } from './scope.mjs';
import { blockFindings } from './site-css.mjs';

export const BLOCK_NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
// names a page already gives a meaning to (EDS's own blocks and the page's frame)
const RESERVED = new Set(['metadata', 'section-metadata', 'library-metadata', 'header', 'footer', 'main', 'section', 'block', 'default']);
const TYPES = new Set(['text', 'richtext', 'image', 'link', 'boolean', 'select', 'number', 'date', 'list']);
const clip = (s, n) => String(s ?? '').slice(0, n);
const kebab = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+/, '').slice(0, 40).replace(/-+$/, '');

// the block's module: an ES module whose default export decorates the block; it may import the site's own scripts (relative or root paths), never
// another origin, and keeps to the rules for generated scripts
export function moduleFindings(js) {
  const s = String(js || ''); const out = scriptFindings(s);
  if (!/\bexport\s+default\b/.test(s)) out.push('it has no default export (export default function decorate(block))');
  for (const m of s.matchAll(/\b(?:import|export)\s+(?:[\w$*{}\s,]+?\s+from\s+)?['"]([^'"]+)['"]/g)) if (!/^(\.{1,2}\/|\/(?!\/))[^:]*\.js$/.test(m[1])) out.push(`it imports ${m[1]}, which is not one of the site's own scripts`);
  return [...new Set(out)];
}

// a contract the schema accepts (design/components/<block>.json): the keys it knows, names as names, the fields' types; what is dropped is said
function contractOf(raw, name, title) {
  let c = raw; if (typeof c === 'string') { try { c = JSON.parse(c); } catch { c = {}; } } if (!c || typeof c !== 'object' || Array.isArray(c)) c = {}; const dropped = [];
  const nameOk = (x) => typeof x === 'string' && BLOCK_NAME.test(x);
  const anatomy = (Array.isArray(c.anatomy) ? c.anatomy : []).filter((p) => { const ok = nameOk(p?.part) && typeof p?.selector === 'string' && p.selector.trim(); if (!ok) dropped.push('a part without a name or selector'); return ok; })
    .map((p) => ({ part: p.part, selector: clip(p.selector, 200), ...(p.repeats === true ? { repeats: true } : {}), ...(p.description ? { description: clip(p.description, 300) } : {}) }));
  // (a type said in other words is that type, a list's fields under any of the names they are given: neither is left out for its word)
  const AS = { string: 'text', heading: 'text', html: 'richtext', 'rich-text': 'richtext', url: 'link', href: 'link', button: 'link', cta: 'link', picture: 'image', img: 'image', icon: 'image', bool: 'boolean', enum: 'select', choice: 'select', array: 'list', repeater: 'list', integer: 'number', email: 'text', tel: 'text', phone: 'text' };
  const prop = (q) => { const p = q && typeof q === 'object' ? { ...q, name: typeof q.name === 'string' && !BLOCK_NAME.test(q.name) ? kebab(q.name.replace(/([a-z0-9])([A-Z])/g, '$1-$2')) : q.name, type: AS[String(q.type || '').toLowerCase()] || q.type } : q; if (p?.type === 'list' && !Array.isArray(p.of)) p.of = [p.items, p.fields, p.properties].find(Array.isArray) || (p.items && typeof p.items === 'object' ? p.items.properties || p.items.fields : null); if (p?.type === 'select' && !Array.isArray(p.options)) p.options = [p.values, p.enum].find(Array.isArray); if (!nameOk(p?.name) || !TYPES.has(p?.type)) { dropped.push(`a field ${p?.name ? `"${clip(p.name, 30)}" ` : ''}without a name or a known type`); return null; }
    const o = { name: p.name, type: p.type }; if (p.required === true) o.required = true; if (Number.isInteger(p.maxLength) && p.maxLength > 0) o.maxLength = p.maxLength;
    if (p.type === 'select') { const opts = (Array.isArray(p.options) ? p.options : []).filter((x) => typeof x === 'string' && x); if (!opts.length) { dropped.push(`the select field "${p.name}" without options`); return null; } o.options = opts; }
    if (['string', 'number', 'boolean'].includes(typeof p.default)) o.default = p.default; if (p.description) o.description = clip(p.description, 300); if (nameOk(p.part) && anatomy.some((a) => a.part === p.part)) o.part = p.part;
    if (p.type === 'list') { const of = (Array.isArray(p.of) ? p.of : []).map(prop).filter(Boolean); if (!of.length) { dropped.push(`the list field "${p.name}" without item fields`); return null; } o.of = of; }
    return o; };
  const properties = (Array.isArray(c.properties) ? c.properties : []).map(prop).filter(Boolean);
  // a look other than the default has a class (its name, when it gave none): the canvas draws it, the save declares it
  const looks = (Array.isArray(c.looks) ? c.looks : []).filter((l) => nameOk(l?.name)).map((l) => ({ name: l.name, ...(nameOk(l.class) ? { class: l.class } : l.name !== 'default' ? { class: l.name } : {}), ...(l.description ? { description: clip(l.description, 300) } : {}), ...(Array.isArray(l.from) && l.from.filter(nameOk).length ? { from: l.from.filter(nameOk).slice(0, 6) } : {}) }));
  const uses = (Array.isArray(c.related?.uses) ? c.related.uses : []).filter(nameOk);
  return { contract: { $schema: 'https://stardust/schema/component/1', name, title: clip(c.title || title || name, 120), ...(anatomy.length ? { anatomy } : {}), ...(properties.length ? { properties } : {}), looks: looks.length ? looks : [{ name: 'default' }], ...(uses.length ? { related: { uses } } : {}) }, dropped };
}

// A block's module runs after the site has made its links into buttons: a link written in <strong> or <em> has its classes by then (button,
// primary, secondary) and the mark is often gone. A module that looks for the mark to choose the class gives every main button the other look
export function buttonFindings(js) { const code = String(js || '').replace(/\/\*[\s\S]*?\*\//g, ' '); const mark = /(?:querySelector(?:All)?|closest|matches)\(\s*(['"`])[^'"`]*\b(?:strong|em)\b[^'"`]*\1/.test(code) || /(?:tagName|nodeName|localName)\s*={2,3}\s*['"](?:strong|em)['"]/i.test(code);
  const dress = /(?:classList\.(?:add|toggle)\([^)]*|className\s*=[^;\n]*|class=[^>\n]*)\b(?:button|btn|primary|secondary)\b/.test(code);
  return mark && dress ? ['it chooses a button\'s look by <strong> or <em>, which the site has already taken away when a block\'s module runs: each authored button link comes with its classes (button, primary, secondary). Move that link itself into place and leave its classes as they are'] : []; }

// the sample content: the block as an author writes it (a div with the block's class, rows of cells), no script, no handlers, no other page's
// address in a link's place of a script; its root carries the block's name
export function sampleOf(html, name) {
  let s = clip(html, 20000).replace(/<script\b[\s\S]*?<\/script\s*>/gi, '').replace(/<(iframe|object|embed|style|link|meta)\b[\s\S]*?(?:<\/\1\s*>|\/?>)/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=$2#$2');
  s = s.trim(); const root = /^<div\b([^>]*)>/i.exec(s); if (!root) return { error: 'The sample content must be the block as an author writes it: <div class="<name>"> with rows of cells.' };
  const cls = /\bclass\s*=\s*(["'])([^"']*)\1/i.exec(root[1]); const list = cls ? cls[2].split(/\s+/).filter(Boolean) : [];
  if (list[0] !== name) { const rest = list.filter((c) => c !== name); s = `<div class="${[name, ...rest].join(' ')}"${root[1].replace(/\s*\bclass\s*=\s*(["'])[^"']*\1/i, '')}>${s.slice(root[0].length)}`; }
  // what the removals above leave is read tag by tag against a list (change-checks.mjs markupFinding): a removal by a pattern can put together
  // what it meant to take out, so the reader has the last word, and a sample with anything it does not know is refused, not mended
  const no = markupFinding(s); if (no) return { error: `The sample content cannot be kept as written (${no}): write it as an author would, with a page's ordinary tags only.` };
  return { html: s };
}

// the block's reference document: the CRD front matter the design system asks for, its intent as the first requirement (to review), how it is
// authored, and the sample content
export function referenceOf({ name, title, note, contract, sample }, day) {
  const rows = (contract.properties || []).map((p, i) => `${i + 1}. ${p.name} (${p.type}${p.required ? ', required' : ''})${p.description ? `: ${p.description}` : ''}`);
  return `---\nid: ${name}\nversion: 0.1.0\nlifecycle: interim\nlast_updated: ${day}\n---\n\n# ${title}\n\nMade in Stardust (${day}): ${String(note || '').replace(/\s+/g, ' ').trim()}\n\n## 1. Requirements\n\n- [review] F1: ${String(note || title).replace(/\s+/g, ' ').trim()}\n\n## 2. Authoring\n\n${rows.length ? `Authoring rows: ${rows.join(' · ')}` : 'See the sample content.'}\n\n## 3. Sample content\n\n\`\`\`html\n${sample}\n\`\`\`\n`;
}

// A direction of a block (FEEDBACK F40): the block itself rewritten (its own stylesheet, module and contract, under the block's own name),
// kept beside the block until it is chosen. While it is a draft it is a block of a name of its own (<block>-<slug>), so its rules and the
// block's never meet on a page that draws both; saved, it goes back under the block's name, in the block's own files, on a branch of its
// own. (A spin-off is no direction: a new block under the name the person gave it, independent from then on.)
const reEsc = (x) => String(x).replace(/[-.]/g, '\\$&');
// a block's class as a selector (.name, not .name-part), in CSS and in a module's selectors, from one name to another
export const renameBlock = (text, from, to) => (from === to ? String(text || '') : String(text || '').replace(new RegExp(`\\.${reEsc(from)}(?![\\w-])`, 'g'), `.${to}`));
// (in a module only where a selector is written, in a string: never a property read as in config.name)
const renameInJs = (text, from, to) => (from === to ? String(text || '') : String(text || '').replace(new RegExp(`(['"\`\\s,>+~(])\\.${reEsc(from)}(?![\\w-])`, 'g'), `$1.${to}`));
const renameRoot = (html, from, to) => String(html || '').replace(/^(\s*<div\b[^>]*?\bclass\s*=\s*["'])([^"']*)/i, (m, a, cls) => `${a}${[to, ...cls.split(/\s+/).filter((c) => c && c !== from && c !== to)].join(' ')}`);
export const directionName = (block, slug) => `${block}-${slug}`.slice(0, 40).replace(/-+$/, '');
// make_direction's arguments as make_block's, under the name it is drawn with. seen: the block's name as its canvas shows it (what the
// direction's CSS names); of: the block it is a direction of (the same, or the block a direction's own canvas descends from)
export function directionArgs(args, { seen, of = seen } = {}) { const slug = kebab(args?.slug || args?.title || '').slice(0, 24).replace(/-+$/, '');
  if (!BLOCK_NAME.test(String(of || '')) || !BLOCK_NAME.test(String(seen || ''))) return { error: 'There is no block here to make a direction of.' };
  if (!slug || slug === of || slug === 'default') return { error: 'The direction needs a name of its own (slug): lowercase words joined by hyphens, for what makes it different.' };
  const name = directionName(of, slug); const sample = renameRoot(args.sample, seen, name);
  return { slug, of, name, args: { name, title: args.title, note: args.note, css: renameBlock(args.css, seen, name), js: renameInJs(args.js, seen, name), contract: args.contract, sample, ...(args.opens ? { opens: args.opens } : {}), ...(args.opens_at ? { opens_at: renameBlock(args.opens_at, seen, name) } : {}) } }; }
// Two ways of a new block (the new interface): the same words given to two runs at once, each making a block in a comment of its own; the
// person picks one, the other stays beside it as its alternative. The pair is a key of its own on both comments: { set, n: 1 | 2 }.
export const twinOf = (raw) => (raw && typeof raw === 'object' && /^w_[a-z0-9]{6,20}$/.test(raw.set || '') && [1, 2].includes(raw.n) ? { set: raw.set, n: raw.n } : null);
// two runs may well think of the same name: the later one is written under a name of its own, its rules, its module and its content with it
export function apart(args, others) { const name = kebab(args?.name || ''); if (!others.includes(name) || !BLOCK_NAME.test(name)) return args;
  let k = 2; while (others.includes(`${name.slice(0, 57)}-${k}`)) k += 1; const own = `${name.slice(0, 57)}-${k}`;
  return { ...args, name: own, ...(args.opens_at ? { opens_at: renameBlock(args.opens_at, name, own) } : {}), css: renameBlock(args.css, name, own), js: renameInJs(args.js, name, own), sample: renameRoot(args.sample, name, own), contract: typeof args.contract === 'string' ? args.contract.replace(new RegExp(`("name"\\s*:\\s*")${reEsc(name)}"`), `$1${own}"`) : args.contract }; }
// a direction as the block's own code, for its save: under the block's name again (its rules, its module's selectors, its contract, its
// reference document); anything else is returned as it is
export function directionAsBlock(made, day = new Date().toISOString().slice(0, 10)) { const of = made?.direction?.of; if (!of || !BLOCK_NAME.test(of) || !BLOCK_NAME.test(made.name || '') || made.name === of) return made;
  const contract = { ...(made.contract || {}), name: of }; const sample = renameRoot(made.sample, made.name, of);
  const b = { ...made, name: of, css: renameBlock(made.css, made.name, of), js: renameInJs(made.js, made.name, of), contract, sample, replaces: true };
  b.md = referenceOf({ name: of, title: contract.title || made.title || of, note: `${made.note || ''} (the ${made.direction.slug || made.name} direction)`.trim(), contract, sample }, day); return b; }

// make_block's arguments, checked: { block: { name, title, note, css, js, contract, md, sample }, findings } or { error }. taken: the site's blocks and
// contracts a new name must not be (the block being revised, same: its own name is fine). site: what the site's own CSS gives every page
// (site-css.mjs: its custom properties, its button, its fonts) and defined: the names a var() may use (the site's, with the design system's
// tokens): a block that rests on a variable the site does not have, draws a button of its own or fakes a bold is refused, saying what the
// site has instead. only: the part of the CSS that is new (a look added to a block made before), the rest left as it was.
// A block's looks kept through a revision: the looks its contract declares (default aside) that the previous version styled and this one
// no longer does (a revision that sent only part of the CSS), and those declared with no rule at all. { dropped: [], unstyled: [] }
const lookNames = (contract) => (Array.isArray(contract?.looks) ? contract.looks : []).map((l) => (typeof l === 'string' ? l : l?.class || l?.name)).filter((n) => typeof n === 'string' && n && n !== 'default');
const styles = (css, cls) => new RegExp(`\\.${cls.replace(/[-]/g, '\\-')}(?![\\w-])`).test(String(css || '').replace(/\/\*[\s\S]*?\*\//g, ''));
export function looksKept(prev, next) { const declared = lookNames(next?.contract); const dropped = declared.filter((c) => prev && styles(prev.css, c) && !styles(next.css, c));
  return { dropped, unstyled: declared.filter((c) => !dropped.includes(c) && !styles(next?.css, c)) }; }
export function madeBlock(args, { taken = [], same = null, prev = null, day = new Date().toISOString().slice(0, 10), site = null, defined = null, only = null } = {}) {
  const asked = String(args?.name || ''); const name = BLOCK_NAME.test(asked) && asked.length <= 40 ? asked : kebab(asked);
  if (!name) return { error: 'The block needs a name: lowercase words joined by hyphens, for what it is.' };
  if (RESERVED.has(name)) return { error: `"${name}" is a name the page already uses for something else: name the block for what it is.` };
  if (name !== same && taken.includes(name)) return { error: `The site already has a block named "${name}": name the new one for what makes it different, or change that block on its own canvas.` };
  const note = clip(args.note, 800).trim(); const title = clip(args.title || '', 120).trim() || name.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
  const css = scopeCss(String(args.css || ''), name); if (/<\/?script|expression\s*\(|javascript:|-moz-binding|behavior\s*:/i.test(css)) return { error: 'That CSS cannot be kept (a script, an expression or a binding in it). Nothing was made.' };
  const js = String(args.js || '').trim(); const why = js ? [...moduleFindings(js), ...buttonFindings(js)] : []; if (why.length) return { error: `The block's module cannot run: ${why.join('; ')}. Nothing was made.` };
  // on the site's design (F38): the names the site defines, its own button, the weights its fonts have
  if (site || defined) { const names = new Set(defined || Object.keys(site?.vars || {})); for (const m of css.matchAll(/(--[\w-]+)\s*:/g)) names.add(m[1]);
    const off = blockFindings({ name, css: only == null ? css : String(only), js, note }, site, { defined: names });
    if (off.refuse.length) return { error: `The ${only == null ? 'block' : 'look'} does not fit this site yet:\n- ${off.refuse.join('\n- ')}\nNothing was made: call it again with ${only == null ? 'the whole block' : 'the look'}, these put right.` }; }
  // (what needs nothing of the site is checked whatever could be read of it: a label that may break inside a word)
  else { const off = blockFindings({ name, css: only == null ? css : String(only), js, note }, null, { defined: null }); if (off.refuse.length) return { error: `The ${only == null ? 'block' : 'look'} cannot be made as it is:\n- ${off.refuse.join('\n- ')}\nNothing was made: call it again with these put right.` }; }
  const sm = sampleOf(args.sample, name); if (sm.error) return { error: `${sm.error} Nothing was made.` };
  const { contract, dropped } = contractOf(args.contract, name, title);
  // a look made from another look (on the board, a variant of a direction) stays drawn with that look's classes through a revision that does
  // not say so (the model writes the contract's looks by name)
  for (const l of contract.looks) { const was = !l.from && prev?.name === name && (prev.contract?.looks || []).find((x) => (x.class || x.name) === (l.class || l.name)); if (was?.from?.length) l.from = was.from; }
  const block = { name, title: contract.title, note, css, js: js || 'export default function decorate() {}', contract, sample: sm.html };
  // a revision keeps the block's looks: one that drops a look's rules while the contract still declares it is refused (its whole CSS, every look)
  const kept = looksKept(prev?.name === name ? prev : null, block); if (kept.dropped.length) return { error: `This revision's CSS has no rules for ${kept.dropped.map((c) => `the ${c} look`).join(' and ')}, which the block's contract still declares and its last version styled: send the block's whole CSS, every look in it (to remove a look, take it out of the contract too). Nothing was made.` };
  block.md = referenceOf(block, day);
  return { block, findings: [...(dropped.length ? [`left out of the contract: ${[...new Set(dropped)].slice(0, 5).join('; ')}`] : []), ...(kept.unstyled.length ? [`the contract declares ${kept.unstyled.join(', ')}, which no rule styles yet`] : [])] };
}

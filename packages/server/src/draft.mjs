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
// The redesign project's draft design system (docs/REDESIGN.md, "The draft"): a named direction, a copy of the site's design/ folder and the
// CSS it drives, kept in Stardust's store for the site and shared by everyone signed in on it, until someone with GitHub access pushes it to a
// design branch. Its alternatives are sibling drafts (a copy of one, `from` it). Every change is a version of it (who, when, what), and any
// version can be brought back. What is agreed is written into the system itself: a token's value, a rule in DESIGN.md, a section of it, a
// field of a block's contract, a stylesheet the draft adds; the project's memory is the design system.
//   draft   { id, site, name, from, base: { sha, from }, files: { 'DESIGN.md', 'tokens/tokens.json', 'components/<block>.json', … }, css: { path:
//           text }, version, at, by, versions: [{ n, at, by, note, files, css }] }
// Plain JavaScript: kept by the server (handlers.mjs design/draft*), drawn by the overlay with draftCss.
import { uploadOf, parsePack } from './design-pack.mjs';
import { rulesMd, rulesOf } from './site-write.mjs';
import { cleanCss } from './change-checks.mjs';

export const draftsKey = (site) => `designdrafts:${site}`;
export const draftKey = (site, id) => `designdraft:${site}:${id}`;
export const DRAFT_ID = /^ds_[a-z0-9]{6,40}$/;
const VERSIONS = 30; const NAME = 80;
const line = (s, n) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export const draftId = () => `ds_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
// the stylesheets a draft may add: the site's own (styles/), a block's (blocks/<name>/<name>.css), nothing that runs
const CSS_PATH = /^(styles\/[a-z0-9-]{1,40}\.css|blocks\/([a-z0-9-]{1,60})\/\2\.css)$/;
const clone = (x) => JSON.parse(JSON.stringify(x));
// an empty system to start from when the site has none yet
export const EMPTY = Object.freeze({ 'DESIGN.md': '---\nname: A new direction\n---\n\n# Design System\n\n## Overview\n\n## Colors\n\n## Typography\n\n## Do\'s and Don\'ts\n', 'tokens/tokens.json': '{}\n' });

// a new draft from a design/ folder's files (the site's, as Stardust reads it; another draft's, for an alternative; or the empty one)
export async function newDraft({ site, name, files, from = null, base = null, by = '', at = new Date().toISOString() }) {
  const got = await uploadOf(files && Object.keys(files).length ? files : EMPTY); if (got.error) return got;
  const d = { id: draftId(), site, name: line(name, NAME) || 'A new direction', ...(from ? { from } : {}), base: base || { sha: got.sha.slice(0, 12), from: 'files' }, files: got.files, css: {}, version: 1, at, by: line(by, 80) };
  d.versions = [{ n: 1, at, by: d.by, note: from ? 'an alternative, copied' : `started from ${base?.from === 'site' ? 'the site\'s design system' : base?.from === 'empty' ? 'nothing' : 'its files'}`, files: clone(d.files), css: {} }];
  return d;
}
// what the list shows of a draft (no files)
export const draftMeta = (d) => ({ id: d.id, name: d.name, ...(d.from ? { from: d.from } : {}), version: d.version, at: d.at, by: d.by, base: d.base, ...(d.pushed ? { pushed: d.pushed } : {}) });

// ---------- changes: what is agreed, written into the system ----------
// tokens/tokens.json as DTCG: a token at a dotted path; its $value set (it exists), or made with its $type (it does not)
function setToken(json, path, value, type) {
  const parts = String(path || '').split('.').filter(Boolean); if (!parts.length || parts.some((p) => !/^[A-Za-z0-9_-]{1,60}$/.test(p))) return 'a token is named by its path, e.g. color.brand.primary';
  if (!['string', 'number'].includes(typeof value) || String(value).length > 300 || /[;{}<>]|url\s*\(|expression\s*\(/i.test(String(value))) return 'a token\'s value is one plain value';
  let node = json; for (const p of parts.slice(0, -1)) { if (node[p] == null) { if (!type) return `there is no token ${path}`; node[p] = {}; } node = node[p]; if (typeof node !== 'object' || '$value' in node) return `${path} is not a token's place`; }
  const last = parts.at(-1); if (node[last] && typeof node[last] === 'object' && '$value' in node[last]) { node[last].$value = value; return null; }
  if (!type) return `there is no token ${path}`; node[last] = { $type: line(type, 30), $value: value }; return null;
}
// DESIGN.md's `## <name>` section given new words (made at the end when it has none)
function setSection(md, name, text) {
  const n = line(name, 60); if (!n || /^#/.test(n)) return { error: 'a section is named as in DESIGN.md, e.g. Colors' }; const body = String(text ?? '').replace(/\r\n/g, '\n').trim(); if (body.length > 20000) return { error: 'that section is too long' };
  const src = String(md || ''); const re = new RegExp(`^##[ \\t]+${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[ \\t]*$`, 'im'); const m = re.exec(src);
  if (!m) return { md: `${src.trimEnd()}\n\n## ${n}\n\n${body}\n` };
  const from = m.index + m[0].length; const nx = src.slice(from).search(/\n##[ \t]/); const end = nx < 0 ? src.length : from + nx;
  return { md: `${src.slice(0, from)}\n\n${body}\n${end < src.length ? `\n${src.slice(end).replace(/^\n+/, '')}` : ''}` };
}
const CONTRACT_KEYS = new Set(['title', 'description', 'looks', 'states', 'content', 'parts', 'rules', 'variants']);
// One change: { token, value, type? } | { rule } | { section, text } | { contract, set: { … } } | { css: path, text } (text '' takes it out).
// Returns the words it is said in, or { error }; files and css are changed in place.
export function applyChange(files, css, c) {
  if (!c || typeof c !== 'object') return { error: 'not a change' };
  if (c.token != null) { let json; try { json = JSON.parse(files['tokens/tokens.json'] || '{}'); } catch { return { error: 'tokens/tokens.json is not JSON' }; }
    const e = setToken(json, c.token, c.value, c.type); if (e) return { error: e }; files['tokens/tokens.json'] = `${JSON.stringify(json, null, 2)}\n`; return { said: `the token ${c.token} is ${c.value}` }; }
  if (c.rule != null) { const r = rulesOf([c.rule]); if (!r.length) return { error: 'a rule is said in a few words' }; const next = rulesMd(files['DESIGN.md'] || EMPTY['DESIGN.md'], r, new Date().toISOString().slice(0, 10));
    if (next) files['DESIGN.md'] = next.text; return { said: next ? `a rule: ${r[0]}` : `the rule was there already: ${r[0]}` }; }
  if (c.section != null) { const r = setSection(files['DESIGN.md'] || EMPTY['DESIGN.md'], c.section, c.text); if (r.error) return r; files['DESIGN.md'] = r.md; return { said: `DESIGN.md's ${line(c.section, 60)}` }; }
  if (c.contract != null) { const b = String(c.contract); if (!/^[a-z0-9-]{1,60}$/.test(b)) return { error: 'a contract is a block\'s, by its name' }; const set = c.set && typeof c.set === 'object' ? c.set : null;
    if (!set || !Object.keys(set).length || Object.keys(set).some((k) => !CONTRACT_KEYS.has(k)) || JSON.stringify(set).length > 20000) return { error: `a contract's change sets some of: ${[...CONTRACT_KEYS].join(', ')}` };
    const p = `components/${b}.json`; let j = {}; try { j = files[p] ? JSON.parse(files[p]) : { name: b }; } catch { return { error: `${p} is not JSON` }; }
    files[p] = `${JSON.stringify({ ...j, ...set, name: j.name || b }, null, 2)}\n`; return { said: `the ${b} block's ${Object.keys(set).join(', ')}` }; }
  if (c.css != null) { const p = String(c.css); if (!CSS_PATH.test(p)) return { error: 'a stylesheet is the site\'s (styles/<name>.css) or a block\'s (blocks/<name>/<name>.css)' }; const t = String(c.text ?? '');
    if (!t.trim()) { delete css[p]; return { said: `${p} taken out` }; } if (!cleanCss(t)) return { error: `${p} has CSS that runs or loads something` }; css[p] = t; return { said: `${p}` }; }
  return { error: 'a change sets a token, a rule, a section of DESIGN.md, a block\'s contract or a stylesheet' };
}
// The changes, together, as one new version (all or none); { draft } or { error }
export async function changeDraft(d, changes, { by = '', note = '', at = new Date().toISOString() } = {}) {
  const list = (Array.isArray(changes) ? changes : []).slice(0, 40); if (!list.length) return { error: 'No change.' };
  const files = clone(d.files); const css = clone(d.css || {}); const said = [];
  for (const c of list) { const r = applyChange(files, css, c); if (r.error) return { error: r.error }; said.push(r.said); }
  const got = await uploadOf(files); if (got.error) return got;
  const n = d.version + 1; const v = { n, at, by: line(by, 80), note: line(note, 300) || said.join('; ').slice(0, 300), files: got.files, css };
  return { draft: { ...d, files: got.files, css, version: n, at, by: v.by, versions: [...(d.versions || []), v].slice(-VERSIONS) }, said };
}
// a version brought back, as a new version
export function restoreDraft(d, n, { by = '', at = new Date().toISOString() } = {}) {
  const v = (d.versions || []).find((x) => x.n === Number(n)); if (!v) return { error: 'No such version.' }; const k = d.version + 1;
  return { draft: { ...d, files: clone(v.files), css: clone(v.css || {}), version: k, at, by: line(by, 80), versions: [...d.versions, { n: k, at, by: line(by, 80), note: `version ${v.n} brought back`, files: clone(v.files), css: clone(v.css || {}) }].slice(-VERSIONS) } };
}

// ---------- drawn: the CSS a draft drives ----------
// its tokens as the custom properties the site's CSS reads (their own names, from the pack), on :root; then the stylesheets it adds
export function draftCss(d) {
  const pack = parsePack(new Map(Object.entries(d.files || {})), ''); const vars = pack.tokens.filter((t) => t.css && t.value !== '' && !/[;{}<>]/.test(t.value)).map((t) => `  ${t.css}: ${t.value};`);
  return [`/* ${d.name}, version ${d.version} (Stardust Live, a draft design system) */`, vars.length ? `:root {\n${vars.join('\n')}\n}` : '',
    ...Object.entries(d.css || {}).sort(([a], [b]) => a.localeCompare(b)).map(([p, t]) => `/* ${p} */\n${t.trim()}`)].filter(Boolean).join('\n\n');
}
// what a draft holds, in numbers (the list, the node's label)
export function draftCounts(d) { const pack = parsePack(new Map(Object.entries(d.files || {})), ''); return { tokens: pack.tokens.length, contracts: Object.keys(pack.components).length, files: Object.keys(d.files || {}).length, css: Object.keys(d.css || {}).length }; }

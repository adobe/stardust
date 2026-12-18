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
// How far a person's stated words hold (docs/MEMORY.md, "How far a preference holds"). What a person says in one request, a preference
// or a thing ruled out, is kept at that request's scope: the block the request was about (wherever that block is worked on), else the
// page it was made on. It holds for the whole site only when their own words say so ("on every page", "across the site", "everywhere").
// Nothing is generalised from one instruction, and nothing widens by being remembered. The same thing said again, in the same scope, is
// one item with its count and where it was said, not a list of repeats. Plain functions over records (records.mjs), used by the brief of
// every action, the comments' ledgers and the view "What Stardust remembers"; what is stored is never rewritten here.
const line = (s, n = 300) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// the person's own words for "everywhere": a reach, not an emphasis ("always", "never" alone say nothing of where)
export const GENERAL = /\b(?:everywhere|every\s?where|site-?wide|across (?:the|this|our|my) (?:whole |entire )?(?:site|website)|(?:on|for|across|in|throughout) (?:the|this|our|my) (?:whole|entire) (?:site|website)|throughout (?:the|this|our) (?:site|website)|(?:on|for|across|in) (?:every|each|all(?: (?:the|our|my))?|any) (?:pages?|blocks?)|all (?:the |our |my )?(?:pages|blocks)|every (?:page|block)|(?:on|across|in|for) (?:our|my|the site['’]s|this site['’]s) (?:pages|blocks)|whole site|entire site|in general|as a rule|from now on|by default|for everything|on (?:this|the|our) site)\b/i;

// Where a stated thing holds: { level: 'site' | 'block' | 'page' | 'request', block?, page?, path? }. record: a record of records.mjs (its
// scope: the page it was made on, the block it was about); says: the words.
export function prefScope(record, says) {
  const s = record?.scope || {}; const page = s.page || undefined; const path = s.path || undefined;
  if (GENERAL.test(String(says || ''))) return { level: 'site' };
  if (s.block) return { level: 'block', block: s.block, ...(page ? { page } : {}), ...(path ? { path } : {}) };
  // (a new page's record is about the page it made, named by its path: its page id is the one it was started from)
  if (record?.action === 'new-page' && path) return { level: 'page', path };
  if (page || path) return { level: 'page', ...(page ? { page } : {}), ...(path ? { path } : {}) };
  return { level: 'request' };
}
export const scopeKey = (sc) => (sc.level === 'site' ? 'site' : sc.level === 'block' ? `block:${sc.block}` : sc.level === 'page' ? `page:${sc.page || sc.path}` : 'request');
// in words, for the view and the brief
export function scopeWords(sc, { you = false } = {}) {
  if (!sc || sc.level === 'site') return you ? 'for the whole site, as you said' : 'for the whole site, as they said';
  if (sc.level === 'block') return `for the ${sc.block} block`;
  if (sc.level === 'page') return sc.path ? `for the page ${sc.path}` : 'for the page it was said on';
  return 'for the request it was said in';
}
// the words a person's own item takes when it is made the site's: its scope goes with it (the site's memory is given to every run on the
// site: what was said for one block must still say so there)
export const promoted = (says, scope) => (scope?.level === 'block' ? `${line(says, 260)} (for the ${scope.block} block)` : scope?.level === 'page' && scope.path ? `${line(says, 260)} (on ${scope.path})` : line(says, 300));
// Does it hold for this action? action: { reach: 'element' | 'page' | 'block', page (its id), path, blocks: the blocks the action touches,
// newPage }. A block's words hold wherever that block is worked on; a page's on that page (never on a block's own board, whose reach is
// the block on every page, nor for a new page); the site's everywhere; a request's nowhere else.
export function prefApplies(sc, action = {}) {
  if (!sc) return false; if (sc.level === 'site') return true;
  if (sc.level === 'block') return (action.blocks || []).includes(sc.block);
  if (sc.level === 'page') return action.reach !== 'block' && !action.newPage && ((!!sc.page && sc.page === action.page) || (!sc.page && !!sc.path && sc.path === action.path));
  return false;
}

// ---------- the same thing said again ----------
const STOP = new Set(['the', 'a', 'an', 'of', 'to', 'with', 'and', 'or', 'on', 'in', 'for', 'its', 'it', 'is', 'are', 'be', 'by', 'as', 'at', 'that', 'this', 'these', 'those', 'use', 'uses', 'used', 'using', 'only', 'instead', 'keep', 'get', 'gets', 'like', 's']);
// the words that carry it: lower case, no punctuation, plurals folded, the filler left out
export const sayingWords = (says) => new Set(String(says || '').toLowerCase().replace(/['’]s\b/g, '').split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w)).map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)));
// two sayings say the same when most of their words are shared: half of all of them, or most of the shorter one's (three words at least)
export function sameSaying(a, b) { const A = a instanceof Set ? a : sayingWords(a); const B = b instanceof Set ? b : sayingWords(b); if (!A.size || !B.size) return false;
  let both = 0; for (const w of A) if (B.has(w)) both += 1; if (both === A.size && both === B.size) return true; if (both < 3) return false;
  return both / (A.size + B.size - both) >= 0.45 || both / Math.min(A.size, B.size) >= 0.6; }

// A person's stated things from their records, each once: the same thing said again in the same scope is one item (the newest words),
// with how often it was said and where. → [{ kind: 'preference' | 'ruled-out', says, record, at, path?, scope, count, same: [{ record,
// kind, says, at }] }], newest first. Nothing is dropped: every wording stays in `same`.
export function statedOf(records) {
  const all = [];
  for (const r of [...(records || [])].filter(Boolean).sort((a, b) => String(b.at).localeCompare(String(a.at)))) for (const [kind, list] of [['preference', r.prefs], ['ruled-out', r.ruledOut]]) for (const raw of Array.isArray(list) ? list : []) { const says = line(raw); if (!says) continue;
    all.push({ kind, says, record: r.id, at: r.at || '', ...(r.scope?.path ? { path: r.scope.path } : {}), scope: prefScope(r, says), words: sayingWords(says) }); }
  const out = [];
  for (const x of all) { const k = scopeKey(x.scope); const had = out.find((o) => scopeKey(o.scope) === k && (o.says.toLowerCase() === x.says.toLowerCase() || [o, ...o.group].some((m) => sameSaying(m.words, x.words))));
    if (had) { had.group.push(x); continue; } out.push({ ...x, group: [] }); }
  return out.map(({ words, group, ...x }) => ({ ...x, count: 1 + group.length, same: group.map((g) => ({ record: g.record, kind: g.kind, says: g.says, at: g.at })) }));
}
// the stated things that hold for an action, as the brief's lines: its own scope's plainly, a wider or other scope's with where it was said
export function statedFor(records, action = {}, { kind = null, max = 12 } = {}) {
  return statedOf(records).filter((x) => (!kind || x.kind === kind) && prefApplies(x.scope, action)).slice(0, max)
    .map((x) => ({ ...x, line: `${x.says}${x.scope.level === 'site' ? '' : ` (said ${scopeWords(x.scope)}${x.count > 1 ? `, ${x.count} times` : ''})`}` }));
}

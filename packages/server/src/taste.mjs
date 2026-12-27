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
// Taste (docs/MEMORY.md, "Taste"): what a person tends to want, learned from what they do, private to them, on every site.
//   signal     one thing they did that says something about their taste: a trait (removes borders, rounder corners…), its context (the
//              block, the page, the site), +1 or -1 (a counterexample), from where. The strongest only: their own edits (the before and
//              after of each property they changed), a choice between variants (the looks of the one they saved out of several), and a
//              discard they said was "not my taste" (a counterexample of that draft's looks). A discard alone says nothing.
//   tendency   the signals of one trait in one context (a block, or anywhere), with counts: proposed only after repetition across different
//              pages (PROPOSE), a preference only once the person confirms it; one counterexample since weakens it, a second fades it, and
//              one unused for long retires (FADE). "Not me" declines it for good.
//   question   a tendency and its opposite in one context, one confirmed and the other proposed or confirmed: never a silent mix, one
//              question, asked once (records, action question, key taste:<family>@<block>); the answer retires one, or both.
// Confirmed taste goes into the memory brief as defaults, never rules: it orders what is offered or decides a close call, never overrides
// what the person asks or the design system. Plain JavaScript, no model call: the traits are read from the properties themselves.

// the traits, each with its words and its opposite (one family each)
export const TRAITS = Object.freeze({
  'borders:off': { says: 'removes borders', past: 'removed borders', family: 'borders', opposite: 'borders:on' }, 'borders:on': { says: 'adds borders', past: 'added borders', family: 'borders', opposite: 'borders:off' },
  'shadows:off': { says: 'removes shadows', past: 'removed shadows', family: 'shadows', opposite: 'shadows:on' }, 'shadows:on': { says: 'adds shadows', past: 'added shadows', family: 'shadows', opposite: 'shadows:off' },
  'corners:rounder': { says: 'rounder corners', past: 'rounded corners', family: 'corners', opposite: 'corners:squarer' }, 'corners:squarer': { says: 'squarer corners', past: 'squared corners', family: 'corners', opposite: 'corners:rounder' },
  'weight:bolder': { says: 'bolder type', past: 'made type bolder', family: 'weight', opposite: 'weight:lighter' }, 'weight:lighter': { says: 'lighter type', past: 'made type lighter', family: 'weight', opposite: 'weight:bolder' },
  'type:larger': { says: 'larger type', past: 'made type larger', family: 'type', opposite: 'type:smaller' }, 'type:smaller': { says: 'smaller type', past: 'made type smaller', family: 'type', opposite: 'type:larger' },
  'space:more': { says: 'more space', past: 'added space', family: 'space', opposite: 'space:less' }, 'space:less': { says: 'less space', past: 'taken space out', family: 'space', opposite: 'space:more' },
  'case:upper': { says: 'uppercase words', past: 'set words in uppercase', family: 'case', opposite: 'case:plain' }, 'case:plain': { says: 'no uppercase', past: 'taken uppercase off', family: 'case', opposite: 'case:upper' },
});
// proposed after this many signals on this many different pages, the last within RECENT; faded after this many counterexamples since it was
// confirmed (one weakens it); retired when nothing has said it for UNUSED
export const PROPOSE = Object.freeze({ count: 3, pages: 2 }); export const FADE = 2;
const DAY = 86400e3; export const RECENT = 90 * DAY; export const UNUSED = 180 * DAY;

const BLOCK = /^[a-z0-9-]{1,60}$/;
const NONE = /^(none|0|0px|0em|0rem|hidden|transparent)$/i;
const WEIGHTS = { normal: 400, bold: 700, lighter: 300, bolder: 700 };
// a length or weight as a number to compare: px, rem and em as px (16), a weight's name as its number; null when it is not one
const num = (v, weight = false) => { const s = String(v || '').trim().toLowerCase(); if (weight && WEIGHTS[s]) return WEIGHTS[s]; const m = /^(-?[\d.]+)(px|rem|em|%)?$/.exec(s); if (!m) return null; const n = Number(m[1]); return m[2] === 'rem' || m[2] === 'em' ? n * 16 : n; };
const dir = (from, to, up, down, weight = false) => { const a = num(from, weight), b = num(to, weight); return a == null || b == null || a === b ? null : b > a ? up : down; };

// The traits of one property changed from one value to another (an edit's before and after): prop in CSS or in the overlay's words
export function traitsOfChange(prop, from, to) {
  const p = String(prop || '').toLowerCase().replace(/-/g, ' '); const f = String(from ?? '').trim(); const t = String(to ?? '').trim(); if (f === t) return [];
  if (/radius/.test(p)) { const d = dir(f, t, 'corners:rounder', 'corners:squarer'); return d ? [d] : []; }
  if (/shadow/.test(p)) return NONE.test(t) && !NONE.test(f) ? ['shadows:off'] : NONE.test(f) && !NONE.test(t) ? ['shadows:on'] : [];
  if (/offset/.test(p)) return []; // (how far an outline stands off says nothing of borders)
  if (/^border|outline/.test(p) && !/color|colour/.test(p)) return NONE.test(t.split(/\s+/)[0]) && !NONE.test(f.split(/\s+/)[0]) ? ['borders:off'] : NONE.test(f.split(/\s+/)[0]) && !NONE.test(t.split(/\s+/)[0]) ? ['borders:on'] : [];
  if (/weight/.test(p)) { const d = dir(f, t, 'weight:bolder', 'weight:lighter', true); return d ? [d] : []; }
  if (/font size|^size/.test(p)) { const d = dir(f, t, 'type:larger', 'type:smaller'); return d ? [d] : []; }
  if (/padding|margin|gap/.test(p)) { const d = dir(f, t, 'space:more', 'space:less'); return d ? [d] : []; }
  if (/transform/.test(p)) return /uppercase/i.test(t) ? ['case:upper'] : /uppercase/i.test(f) ? ['case:plain'] : [];
  return [];
}
// The traits of an edit's lines, as the overlay writes them ("Title: font size 16px → 24px, radius 4px → 12px"): each property's last word
// before the arrow is its value before, the first after it its value after
export function traitsOfLines(lines) {
  const out = new Set();
  for (const l of Array.isArray(lines) ? lines : []) { const body = String(l || '').replace(/^[^:]*:\s*/, '');
    for (const m of body.matchAll(/([a-z][a-z ,-]*?)\s+([^\s,→][^,→]*?)\s+→\s+([^,]+)/gi)) { const words = `${m[1]} ${m[2]}`.trim().split(/\s+/); const from = words.pop(); const prop = words.join(' ');
      for (const tr of traitsOfChange(prop, from, m[3].trim().split(/\s+/)[0])) out.add(tr); } }
  return [...out];
}
// The traits a look's CSS has on its own (no before): borders and shadows taken off or put on, corners round or square, uppercase
export function traitsOfCss(css) {
  const out = new Set();
  for (const m of String(css || '').matchAll(/([a-z-]+)\s*:\s*([^;{}]+)/gi)) { const p = m[1].toLowerCase(); const v = m[2].trim().replace(/\s*!important$/, '');
    if (/^border(-(top|right|bottom|left))?(-(width|style))?$/.test(p)) out.add(NONE.test(v.split(/\s+/)[0]) ? 'borders:off' : 'borders:on');
    else if (p === 'box-shadow') out.add(NONE.test(v) ? 'shadows:off' : 'shadows:on');
    else if (/radius$/.test(p)) { const n = num(v.split(/\s+/)[0]); if (n === 0) out.add('corners:squarer'); else if (n != null && (n >= 16 || /%$/.test(v))) out.add('corners:rounder'); }
    else if (p === 'text-transform' && /uppercase/i.test(v)) out.add('case:upper'); }
  // a rule that both takes a thing off and puts it on says neither
  for (const [a, b] of [['borders:off', 'borders:on'], ['shadows:off', 'shadows:on']]) if (out.has(a) && out.has(b)) { out.delete(a); out.delete(b); }
  return [...out];
}

// one signal, checked: { id, trait, block, site, page, polarity, weight, source, at }
export function signalOf(x) {
  if (!x || !TRAITS[x.trait]) return null; const id = String(x.id || '').slice(0, 160); if (!id) return null;
  return { id, trait: x.trait, block: BLOCK.test(x.block || '') ? x.block : null, site: String(x.site || '').slice(0, 160) || null, page: String(x.page || '').slice(0, 300) || null,
    polarity: x.polarity === -1 ? -1 : 1, weight: Number.isFinite(+x.weight) && +x.weight > 0 ? Math.min(1, +x.weight) : 1, source: ['edit', 'choice', 'not-my-taste'].includes(x.source) ? x.source : 'edit', at: String(x.at || new Date().toISOString()).slice(0, 40) };
}
// signals of one action, by trait (one per trait: an edit stretch's, a choice's, a discard's), the id its source's own
export const signalsOf = ({ traits, source, ref, polarity = 1, block = null, site = null, page = null, at }) => [...new Set(traits || [])].map((trait) => signalOf({ id: `${source}:${ref}:${trait}`, trait, block, site, page, polarity, source, at })).filter(Boolean);

export const tasteKey = (trait, block) => `${trait}@${block || '*'}`;
const parseKey = (k) => { const m = /^([a-z]+:[a-z]+)@([a-z0-9-]{1,60}|\*)$/.exec(String(k || '')); return m && TRAITS[m[1]] ? { trait: m[1], block: m[2] === '*' ? null : m[2] } : null; };
export const keyOk = (k) => !!parseKey(k);
const where = (block) => (block ? `On ${block} blocks` : 'Anywhere');
export const tasteWords = (trait, block) => `${where(block)}: ${TRAITS[trait].says}`;
const time = (at) => Date.parse(at) || 0;

// Where each tendency stands, from the person's signals and their decisions ({ key, status: confirmed | declined | retired, says, at }):
// [{ key, trait, block, says, count, pages, sites, counter, last, status, decidedAt, since }], status one of forming (not shown), proposed,
// confirmed, weakened (one counterexample since it was confirmed), faded (FADE or more), retired (unused, or by an answer), declined
export function tendencies(signals = [], decisions = [], now = Date.now()) {
  const groups = new Map(); const dec = new Map((decisions || []).filter((d) => keyOf(d)).map((d) => [d.key, d]));
  for (const s of signals || []) { if (!TRAITS[s?.trait]) continue; const k = tasteKey(s.trait, s.block); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
  for (const k of dec.keys()) if (!groups.has(k)) groups.set(k, []);
  const out = [];
  for (const [key, list] of groups) { const { trait, block } = parseKey(key); const opp = groups.get(tasteKey(TRAITS[trait].opposite, block)) || [];
    const pos = list.filter((s) => s.polarity !== -1); const own = list.filter((s) => s.polarity === -1); const neg = [...own, ...opp.filter((s) => s.polarity !== -1)];
    const d = dec.get(key); const last = Math.max(0, ...pos.map((s) => time(s.at)));
    const t = { key, trait, block, says: d?.says || tasteWords(trait, block), count: pos.length, pages: new Set(pos.map((s) => s.page).filter(Boolean)).size, sites: new Set(pos.map((s) => s.site).filter(Boolean)).size,
      counter: neg.length, last: last ? new Date(last).toISOString() : null, ...(d ? { decidedAt: d.at } : {}) };
    if (d?.status === 'declined' || d?.status === 'retired') t.status = d.status;
    // (counterexamples since the confirmation: those beyond the count it was confirmed with, else those after its time)
    else if (d?.status === 'confirmed') { const since = Number.isInteger(d.counter) ? Math.max(0, neg.length - d.counter) : neg.filter((s) => time(s.at) > time(d.at)).length; t.since = since;
      t.status = now - Math.max(last, time(d.at)) > UNUSED ? 'retired' : since >= FADE ? 'faded' : since === 1 ? 'weakened' : 'confirmed'; }
    // (proposed against its own counterexamples; its opposite done as often makes a question, not a silent mix: contradictions)
    else t.status = pos.length >= PROPOSE.count && t.pages >= PROPOSE.pages && pos.length > own.length && now - last < RECENT ? 'proposed' : 'forming';
    out.push(t); }
  return out.sort((a, b) => String(b.last).localeCompare(String(a.last)));
}
const keyOf = (d) => (d && keyOk(d.key) ? d.key : null);
const LIVE = new Set(['confirmed', 'weakened']);
// A tendency and its opposite in one context, both held (confirmed, even faded since) or proposed, at least one of them past forming: one
// question, unless answered before (answered: the question keys already answered). Neither is offered as a tendency meanwhile. Its options:
// the one done most lately first (the likely one), the other, and neither.
export function contradictions(list, answered = new Set()) {
  const by = new Map(list.map((t) => [t.key, t])); const out = []; const seen = new Set();
  const held = (x) => LIVE.has(x.status) || x.status === 'faded'; const live = (x) => held(x) || x.status === 'proposed';
  for (const t of list) { if (!live(t)) continue; const o = by.get(tasteKey(TRAITS[t.trait].opposite, t.block)); if (!o || !live(o)) continue;
    const q = `taste:${TRAITS[t.trait].family}@${t.block || '*'}`; if (seen.has(q) || answered.has(q)) continue; seen.add(q);
    const [a, b] = [t, o].sort((x, y) => String(y.last).localeCompare(String(x.last))); const sub = (x) => (held(x) ? 'as you confirmed' : 'what you have done lately');
    const cap = (x) => TRAITS[x.trait].says.replace(/^./, (c) => c.toUpperCase());
    out.push({ key: q, says: `${where(t.block)}, you have ${TRAITS[a.trait].past} (${a.count} times, lately) and ${TRAITS[b.trait].past} (${b.count} times). Which holds now?`,
      options: [{ id: a.key, title: cap(a), sub: sub(a) }, { id: b.key, title: cap(b), sub: sub(b) }, { id: 'neither', title: 'It depends on the page', sub: 'Stardust keeps neither as your taste' }], keys: [a.key, b.key] }); }
  return out;
}
// what the person sees of their taste: the tendencies past forming (a proposed one that is half of a question waits for its answer)
export function tasteView(signals, decisions, answered, now = Date.now()) { const list = tendencies(signals, decisions, now); const qs = contradictions(list, answered);
  const asked = new Set(qs.flatMap((q) => q.keys)); return { tendencies: list.filter((t) => t.status !== 'forming' && t.status !== 'declined' && !(t.status === 'proposed' && asked.has(t.key))), questions: qs }; }
// The brief's taste slot: confirmed (and weakened) tendencies that bear on the action (anywhere, or a block it touches; every block on a page's
// action that names none), as lines; a tendency half of an open question stays out until it is answered
export function tasteLines(signals, decisions, answered, { blocks = null } = {}, now = Date.now()) {
  const { tendencies: list, questions } = tasteView(signals, decisions, answered, now); const open = new Set(questions.flatMap((q) => q.keys)); const bs = blocks ? new Set(blocks) : null;
  return list.filter((t) => LIVE.has(t.status) && !open.has(t.key) && (!t.block || !bs || !bs.size || bs.has(t.block))).slice(0, 8)
    .map((t) => `- ${t.says} (${t.count} time${t.count === 1 ? '' : 's'} on ${t.pages} page${t.pages === 1 ? '' : 's'}${t.sites > 1 ? `, ${t.sites} sites` : ''}${t.status === 'weakened' ? '; weakened by a counterexample since' : ''})`);
}
// an answer to a question: the decisions it makes (the kept one confirmed, the other retired; neither: both retired)
export function answerOf(q, pick, at = new Date().toISOString()) {
  if (!q) return null; if (pick === 'neither') return q.keys.map((key) => ({ key, status: 'retired', at, why: 'it depends on the page' }));
  if (!q.keys.includes(pick)) return null; return q.keys.map((key) => ({ key, status: key === pick ? 'confirmed' : 'retired', at, ...(key === pick ? {} : { why: 'the other one holds now' }) }));
}

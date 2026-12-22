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
// A request in the redesign project, from the designer's words to the changes written into the draft (docs/REDESIGN.md, "A request reaches the
// site's CSS"). Up to three readings by the model, each one call (no tools):
//   1. the draft and what the site's CSS writes, in short: it answers the changes at once (a question, a rule, a token nothing else writes),
//      or the declarations it needs to see;
//   2. those declarations, numbered: it answers the whole change, tokens and exact overrides by number; what cannot be taken (an override of
//      a number it was not shown, a token whose name would lie, a stylesheet of its own) goes back to it once;
//   3. after the pages were drawn with it (the overlay measures them before and after): the overrides that drew no change, with what is still
//      written in those stylesheets, once.
// What was drawn is said in numbers; a request that changed nothing visible says so.
import { parsePack } from './design-pack.mjs';
import { askContent, askAnswerOf, SYSTEM_ASK, ASK_DIRECTIONS } from './draft.mjs';
import { inventoryIndex, inventoryFor, overridesOf, nameProblem } from './design-inventory.mjs';

const clip = (s, n) => String(s ?? '').slice(0, n);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// the answer's changes checked against the draft and the inventory: { changes (as changeDraft takes them), overrides, problems, touched }
function taken(d, inv, a, shown) { const pack = parsePack(new Map(Object.entries(d.files || {})), ''); const byPath = new Map(pack.tokens.map((t) => [t.path, t])); const problems = []; const changes = [];
  for (const c of a.changes) { if (c.css != null && inv.length) { problems.push(`a stylesheet of your own (${clip(c.css, 60)}) is not taken: override the site's rules by their numbers`); continue; }
    if (c.token != null && byPath.has(String(c.token))) { const why = nameProblem(byPath.get(String(c.token)), c.value); if (why) { problems.push(why); continue; } }
    changes.push(c); }
  const o = overridesOf(inv, a.overrides, { shown }); problems.push(...o.problems);
  if (o.overrides.length) changes.push({ overrides: o.overrides.map(({ file, media, selector, set }) => ({ file, media, selector, set })) });
  // the tokens it changes, as the custom properties the site's CSS reads
  const touched = new Set(a.changes.filter((c) => c.token != null).map((c) => byPath.get(String(c.token))?.css || `--${String(c.token).replace(/\./g, '-')}`));
  return { changes, overrides: o.overrides, problems, touched }; }

// A request: { say, changes, check, counts } or { error }. llm(messages) → the model's text (the caller's own call, with the instructions
// SYSTEM_ASK); d: the draft; inv: the site's inventory ([] when its stylesheets could not be read: the request then changes the draft alone).
// open: the request was made with nothing selected. The model is then told it may answer two to four directions in place of changes (a
// new character of the whole design): { say, changes: [], directions: [{ name, line, brief }] }, nothing to write. Without open the
// paragraph is not sent, and directions in an answer are not read. They are read after the second reading too: the instructions tell
// the model to ask for declarations first when an idea touches the site's CSS, and a model that did so answers its directions then.
export async function askDraft({ llm, d, text, inv = [], open = false }) {
  const index = inventoryIndex(inv); const first = { role: 'user', content: askContent(d, text, index, open ? ASK_DIRECTIONS : '') }; const messages = [first]; let calls = 0;
  const ask = async () => { calls += 1; const raw = await llm(messages); const a = askAnswerOf(raw); if (!a.error) messages.push({ role: 'assistant', content: raw }); return a; };
  let a = await ask(); if (a.error) return a; let shown = null; let given = null;
  // (directions and nothing to write: the answer, with no change)
  const directions = (x) => (open && x.directions.length && !x.changes.length && !x.overrides.length ? { say: x.say, changes: [], directions: x.directions, calls, dropped: [], counts: {}, check: { targets: [], tokens: [], left: [] } } : null);
  if (!a.needs.length && directions(a)) return directions(a);
  if (a.needs.length && inv.length) { given = inventoryFor(inv, a.needs); shown = new Set(given.entries.map((e) => e.at));
    messages.push({ role: 'user', content: given.entries.length ? `The declarations you asked for (${given.entries.length}${given.cut ? ` of ${given.total}: the literals first; ask narrower for the rest` : ''}), as file | media query | selector | property: value:\n${given.text}\n\nNow answer the whole change (say, changes, overrides by number, left).` : 'No declaration of the site matches what you asked for. Answer the change with what you have (say, changes).' });
    a = await ask(); if (a.error) return a; }
  if (directions(a)) return directions(a);
  let t = taken(d, inv, a, shown);
  if (t.problems.length) { messages.push({ role: 'user', content: `These could not be taken:\n${[...new Set(t.problems)].slice(0, 20).map((p) => `- ${p}`).join('\n')}\nAnswer the whole change again, with these put right.` });
    const b = await ask(); if (!b.error) { a = b; t = taken(d, inv, a, shown); } }
  // what it was shown, counted: overridden, changed through a token it changes, left as written
  const over = new Set(t.overrides.map((o) => o.at)); const sameRule = new Set(t.overrides.map((o) => `${o.file}\n${o.media}\n${o.selector}`));
  const es = given?.entries || []; const byToken = es.filter((e) => !over.has(e.at) && [...t.touched].some((v) => e.value.includes(`var(${v}`)));
  const left = es.filter((e) => !over.has(e.at) && !byToken.includes(e) && !sameRule.has(`${e.file}\n${e.media}\n${e.selector}`));
  return { say: a.say, changes: t.changes, calls, dropped: t.problems.length ? [...new Set(t.problems)].slice(0, 8) : [],
    counts: { shown: es.length, cut: given?.cut || 0, overridden: t.overrides.length, byToken: byToken.length, left: left.length, files: new Set(t.overrides.map((o) => o.file)).size },
    // what the overlay measures on the drawn pages: the rules overridden, and the properties they set
    // (and what it was shown and left as written, where that draws something: the overlay says how many elements each still draws)
    check: { targets: t.overrides.map((o) => ({ at: o.at, selector: o.selector, media: o.media, props: Object.keys(o.set) })), tokens: [...t.touched],
      left: left.filter((e) => !NOTHING.test(e.value)).slice(0, 80).map((e) => ({ at: e.at, selector: e.selector, media: e.media })) } }; }
const NOTHING = /^(none|0|0px|transparent|unset|initial|inherit|normal|auto)$/i;

// What was written, in a sentence after the model's own: how much of what the site writes the change reached
export function reachSays(c) { if (!c?.shown) return ''; const parts = [c.overridden ? `${plural(c.overridden, 'rule')} overridden in ${plural(c.files, 'stylesheet')}` : '', c.byToken ? `${c.byToken} changed through the tokens` : '', c.left ? `${c.left} left as written` : ''].filter(Boolean);
  return `Of the ${plural(c.shown, 'declaration')} of the site's CSS it touches${c.cut ? ` (${c.cut} more were not read)` : ''}: ${parts.join(', ') || 'none changed'}.`; }

// What the overlay measured on the pages and blocks it draws, before and after: { frames, changed (elements that look different), targets:
// [{ at, matched, changed, state, off }], elsewhere: { n, by: [{ where, n }] } }, read: { missed: targets that drew no change, said }
export function drawnRead(m) { const targets = (Array.isArray(m?.targets) ? m.targets : []).slice(0, 400).map((x) => ({ at: Number(x?.at), matched: Number(x?.matched) || 0, changed: Number(x?.changed) || 0, state: !!x?.state, off: !!x?.off })).filter((x) => Number.isInteger(x.at));
  const frames = Number(m?.frames) || 0; const changed = Number(m?.changed) || 0; const seen = targets.filter((x) => !x.state && !x.off && x.matched > 0); const missed = seen.filter((x) => !x.changed);
  const else_ = { n: Number(m?.elsewhere?.n) || 0, by: (Array.isArray(m?.elsewhere?.by) ? m.elsewhere.by : []).slice(0, 8).map((x) => ({ where: clip(x?.where, 60), n: Number(x?.n) || 0 })) };
  // (the declarations the request left as written that the frames draw: [{ at, matched }])
  const left = (Array.isArray(m?.left) ? m.left : []).slice(0, 80).map((x) => ({ at: Number(x?.at), matched: Number(x?.matched) || 0 })).filter((x) => Number.isInteger(x.at) && x.matched > 0);
  return { frames, changed, targets, seen, missed, left, elsewhere: else_ }; }
export function drawnSays(dr, { inv = [] } = {}) { if (!dr.frames) return 'It was not checked on drawn pages (none was drawn here).'; const where = `the ${plural(dr.frames, 'page or block', 'pages and blocks')} drawn here`;
  if (!dr.changed) return `Nothing visible changed on ${where}: the draft is changed, but no element looks different. Say what should look different, or where.`;
  const by = new Map(inv.map((e) => [e.at, e])); const names = (xs) => [...new Set(xs.map((x) => by.get(x.at)?.selector).filter(Boolean))].slice(0, 4).map((s) => clip(s, 50)).join('; ');
  const parts = [`${plural(dr.changed, 'element')} look${dr.changed === 1 ? 's' : ''} different on ${where}`];
  if (dr.seen.length) parts.push(`${dr.seen.length - dr.missed.length} of the ${plural(dr.seen.length, 'overridden rule')} found there changed what they draw${dr.missed.length ? ` (no change from: ${names(dr.missed)}${dr.missed.length > 4 ? '…' : ''})` : ''}`);
  if (dr.elsewhere.n) parts.push(`${dr.elsewhere.n} of the elements changed outside those rules, through the tokens${dr.elsewhere.by.length ? ` (${dr.elsewhere.by.slice(0, 5).map((x) => `${x.where} ${x.n}`).join(', ')})` : ''}`);
  if (dr.left.length) parts.push(`${plural(dr.left.length, 'declaration')} it touches ${dr.left.length === 1 ? 'is' : 'are'} left as written and drawn there (${names(dr.left)}${dr.left.length > 4 ? '…' : ''})`);
  return `${parts.join('; ')}.`; }

// The one more round, after drawing: the overrides that drew no change, with what those stylesheets still write for the same properties.
// { say, changes, check, counts } (changes may be none: what is left is right), or { error }
export async function fixDraft({ llm, d, text, inv, dr, did = [] }) { const by = new Map(inv.map((e) => [e.at, e])); const missed = dr.missed.map((x) => by.get(x.at)).filter(Boolean); const leftDrawn = (dr.left || []).map((x) => ({ e: by.get(x.at), n: x.matched })).filter((x) => x.e); if (!missed.length && !leftDrawn.length) return { say: '', changes: [], check: { targets: [], tokens: [] }, calls: 0 };
  const done = new Set([...did, ...leftDrawn.map((x) => x.e.at)]); const props = new Set(missed.map((e) => e.group)); const files = new Set(missed.map((e) => e.file));
  const near = inv.filter((e) => files.has(e.file) && props.has(e.group) && !done.has(e.at)).slice(0, 220); const shown = new Set([...near.map((e) => e.at), ...missed.map((e) => e.at), ...leftDrawn.map((x) => x.e.at)]);
  const line = (e) => `#${e.at} ${e.file}${e.media ? ` | ${e.media}` : ''} | ${e.selector} | ${e.prop}: ${e.value}`;
  const messages = [{ role: 'user', content: [...askContent(d, text, ''), { type: 'text', text: `Your change is written into the draft (above, as it is now) and was drawn on the site's pages.${missed.length ? ` These overrides drew no visible change on the elements they match, so another rule of the site still draws them:\n${missed.map(line).join('\n')}\n\nThe other declarations those stylesheets write for the same properties, not overridden yet:\n${near.map(line).join('\n') || '(none)'}` : ''}${leftDrawn.length ? `\n\nThese declarations you were shown and left as written are drawn on the pages (how many elements each matches): the request said where it applies, so override each one it applies to.\n${leftDrawn.map((x) => `${line(x.e)}   (${x.n} element${x.n === 1 ? '' : 's'})`).join('\n')}` : ''}\n\nAnswer what is still needed for the request to show there (say, overrides by number; a token only if one is missing), or {"say":"<why what is left is right>","changes":[]} if nothing is.` }] }];
  let a; try { a = askAnswerOf(await llm(messages)); } catch (e) { return { error: clip(e?.message || e, 200) }; } if (a.error) return a; const t = taken(d, inv, a, shown);
  return { say: a.say, changes: t.changes, calls: 1, counts: { overridden: t.overrides.length }, check: { targets: t.overrides.map((o) => ({ at: o.at, selector: o.selector, media: o.media, props: Object.keys(o.set) })), tokens: [...t.touched] } }; }
export { SYSTEM_ASK };

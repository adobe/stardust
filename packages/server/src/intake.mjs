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
// Act or ask (docs/AGENT.md, "Act or ask"): any input, in one place, read and acted on, or one short question asked.
//   readInput  what the creator gave, read in code (no model, so it is fast and testable): the request split into intent, findings (their
//              words with figures or evidence), content (quoted words, a pasted table, files given as content), constraints (keep, never,
//              without…), and the signals the rules read (a count, the outputs it names, a path, links, a question, two competing intents).
//   decide     the written rules (RULES, in order: the first that applies decides): act on the output that is clear (an element, a changed
//              page, variants, a new page, a block, the design system, an answer, or one of Stardust's own tools the request names: the
//              part handed to Figma is the Figma tool's, never a thing the model says it cannot do), saying what was assumed; or ask one question with
//              options, the likely one first, only when the decision is the creator's (competing intents, exploring or changing, where a new
//              page goes) or something cannot be read. Never about the reach: the reach is the one the creator pointed at or named.
//   memory     a question answered before is not asked again (the same key: the kind of question where it was asked); its answer is
//              assumed and said. Questions and answers are records (records.mjs, action question).
// The entry points are shortcuts, not gates: where the input came from (scope.where) is where the rules start, never where they stop.

import { moveOf } from './moves.mjs';

export const OUTPUTS = ['define', 'answer', 'element', 'changed-page', 'variants', 'new-page', 'block', 'design-system', 'tool'];
export const WHERE = ['page', 'board-page', 'board-block', 'board-system', 'comment'];
const clip = (s, n = 400) => String(s ?? '').slice(0, n);
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, a: 1, an: 1 };

// ---------- reading the input ----------
const VARIANTS = /\b(variants?|versions?|alternatives?|options|takes|explorations?|a\/b(?: test)?)\b/i;
const COUNT = /\b(\d|one|two|three|four|five|six|an?)\s+(?:[a-z-]+\s+){0,2}(?:variants?|versions?|alternatives?|options|takes?|explorations?)\b/i;
const EXPLORE = /\b(try|trying|explore|ideas?|what if|different ways?|play with|experiment|options for)\b/i;
const NEW_PAGE = /\b(?:new|landing)\s+page\b|\b(?:create|make|build|add|write)\s+(?:me\s+)?an?\s+(?:[a-z-]+\s+){0,3}page\b/i;
const NEW_BLOCK = /\b(?:new|another)\s+block\b|\b(?:create|make|build|design)\s+an?\s+(?:[a-z-]+\s+){0,3}block\b/i;
const SYSTEM = /\bdesign system\b|\btokens?\b|\bsite-?wide\b|\b(?:on |across )?(?:every|each) pages?\b|\ball(?: the)? pages\b|\beverywhere on the site\b|\bacross the site\b/i;
const ASKING = /^(why|what|how|which|who|where|when|is|are|does|do|did|has|have|should|was|were)\b/i;
const POLITE = /^(can|could|would|will) you\b|^please\b/i;
const DOING = /\b(make|change|add|remove|delete|move|put|swap|replace|use|turn|set|give|show|hide|shorten|rewrite|reword|bring|drop|cut|redesign|restyle|improve|fix)\b/i;
const CONSTRAINT = /\b(keep|don'?t|do not|must not|mustn'?t|never|without (?:changing|touching|losing)|leave\b.*\bas (?:it|they) (?:is|are)|stays? as)\b/i;
const FINDING = /\d+(?:[.,]\d+)?\s?%|\b\d[\d,.]*\s+(?:visitors|users|views|visits|clicks|people|customers|members|sessions)\b|\b(?:the data|our data|analytics|survey|research|interviews?|feedback|complain|we found|we know|we see)\b|\b(?:visitors|users|customers|members|people|shippers|they) (?:say|said|tell us|told us|report|reported)\b/i;
const QUOTED = /["“]([^"”]{3,})["”]/g;
const PATHS = /(?:^|[\s(])(\/[a-z0-9][a-z0-9/_-]*)/gi;
const LINKS = /\bhttps?:\/\/[^\s<>"')]+/gi;
// asking what to improve, rather than for a change (the define stage)
const DEFINE = /\bwhat (?:should|could|can|would) (?:i|we|you) (?:improve|change|fix|do better|work on)\b|\bwhat to improve\b|\bwhat (?:could|can|should) be (?:better|improved)\b|\b(?:suggest|propose) (?:some |any )?(?:improvements?|changes|ideas)\b|\bwhere (?:are|do) (?:we|visitors|people) (?:lose|losing|drop|struggle)\b|\bopportunit(?:y|ies)\b|\bhow (?:can|could) (?:i|we) improve (?:this|the) page\b|\bwhat(?:'s| is) (?:not )?working\b|\bimprove (?:this|the) page\b(?!.*\b(?:by|with|so)\b)/i;
// Words inside quotes (straight or curly, double or single, guillemets) are what the person points at: a heading's own words, a label,
// content for the page. They are never what is asked: that is read from the words outside them. outside(t): the text with the words
// inside each pair of quotes taken out and the pair left where it stood, so that no two words that were apart come together. An
// apostrophe opens nothing (the block's, visitors', don't, '90s): a single quote opens where no letter stands before it and closes
// where none follows; a quote that is not closed takes nothing out. A text that is nothing but quoted words is read whole: there is
// nothing outside to read. (The quoted words stay in the request's text and its parts: they go on as content, as before.)
// Read so only for a request that says it is to be (readInput's outsideQuotes: the new interface's requests, as the route tells them,
// handlers.mjs ask/route). Any other request is read whole, quoted words and all, as it always was: its answer is the one of before.
const SPANS = /["“][^"”]*["”]|«[^«»]*»|‹[^‹›]*›|‘[^‘’]*(?:’(?=[\p{L}\p{N}])[^‘’]*)*’(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])'(?=\S)[^'\n]*(?:'(?=[\p{L}\p{N}])[^'\n]*)*(?<=\S)'(?![\p{L}\p{N}])/gu;
const whole = (t) => t;
export const outside = (t) => { const s = String(t ?? ''); const o = s.replace(SPANS, (m) => `${m[0]}${m.at(-1)}`); return /[\p{L}\p{N}]/u.test(o) ? o : s; };
const sentencesOf = (t) => String(t || '').replace(/\r/g, '').split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean);
// a pasted table: three lines or more cut the same way (tabs, pipes, or commas)
const tableOf = (t) => { const ls = String(t || '').split('\n').filter((l) => l.trim()); for (const sep of ['\t', '|', ',']) { const rows = ls.filter((l) => l.split(sep).length >= 3); if (rows.length >= 3) return rows.join('\n'); } return ''; };
// two intents joined by "or" in one request ("calmer or more playful"), not a count ("one or two") nor a choice of words to keep
const competingOf = (s, out = whole) => { const m = /^(?:please\s+)?(?:make|let|give|go|have)\b(.*?)\b(\w[\w\s-]{1,40}?)\s+or\s+(?:a\s+|an\s+)?((?:more\s+|less\s+)?\w[\w\s-]{1,40}?)[.!?]?$/i.exec(s.trim());
  const w = out(s); if (!m || /\b(one|two|three|\d)\s+or\b/i.test(w) || VARIANTS.test(w)) return null; return [`${m[1]} ${m[2]}`.trim(), m[3].trim()].map((x) => x.replace(/^(it|the page|this)\s+/i, '').trim()); };

// What the creator gave, read: { text, parts: { intent, findings: [], content, constraints }, signals: { n, variants, explore, newPage, path,
// newBlock, system, question, competing, links, paths, table, files } }. refs: the files given, each { id, as: 'content' | 'evidence' }.
// outsideQuotes: true reads what is asked outside the quoted words (above), and the input says so (outsideQuotes: true) for the rules
// that read its words themselves; without it the input is the one of before, with no such field.
export function readInput({ text = '', refs = [], outsideQuotes = false } = {}) {
  const t = clip(text, 4000).trim(); const table = tableOf(t); const body = table ? t.replace(table, ' ').trim() : t;
  // (o: the request outside its quoted words, which every signal of what is asked reads; a sentence is a constraint or a finding by
  // its words outside the quotes too. Paths, links, the table and the content are read from the whole. Without outsideQuotes, o is
  // the request itself and every line below reads what it read before)
  const out = outsideQuotes === true ? outside : whole; const o = out(t); const parts = { intent: [], findings: [], content: [], constraints: [] };
  for (const s of sentencesOf(body)) { const w = out(s); if (CONSTRAINT.test(w) && !/^(make|change|add)\b/i.test(s)) parts.constraints.push(s); else if (FINDING.test(w) && !DOING.test(w)) parts.findings.push(s); else parts.intent.push(s); }
  const quoted = [...t.matchAll(QUOTED)].map((m) => m[1]); if (quoted.length) parts.content.push(...quoted.map((q) => `"${q}"`)); if (table) parts.content.push(table);
  const first = out(sentencesOf(t)[0] || ''); const c = COUNT.exec(o); const files = (Array.isArray(refs) ? refs : []).slice(0, 20);
  const pathFor = NEW_PAGE.test(o) ? ([...t.matchAll(PATHS)].map((m) => m[1].toLowerCase().replace(/\/+$/, ''))[0] || null) : null;
  const signals = { n: c ? Math.min(6, Math.max(1, Number(c[1]) || NUM[c[1].toLowerCase()] || 1)) : null, variants: VARIANTS.test(o), explore: EXPLORE.test(o) && !c,
    newPage: NEW_PAGE.test(o) && !/\bvariants? of (?:this|the) page\b/i.test(o), path: pathFor, newBlock: NEW_BLOCK.test(o), system: SYSTEM.test(o),
    question: (t.endsWith('?') || ASKING.test(first)) && !/^what if\b/i.test(first) && !POLITE.test(first) && !(DOING.test(first) && /^(should|can|could)\b/i.test(first)) && !c,
    competing: sentencesOf(body).map((s) => competingOf(s, out)).find(Boolean) || null, links: [...t.matchAll(LINKS)].map((m) => m[0]).slice(0, 6),
    define: DEFINE.test(o), dataOnly: !parts.intent.length && (parts.findings.length > 0 || !!table || files.filter((r) => r?.as !== 'content').length > 0),
    paths: [...t.matchAll(PATHS)].map((m) => m[1].toLowerCase().replace(/\/+$/, '')).filter((p) => p && p !== pathFor).slice(0, 6), table: !!table,
    files: { content: files.filter((r) => r?.as === 'content').length, evidence: files.filter((r) => r?.as !== 'content').length } };
  return { text: t, parts: { intent: parts.intent.join(' '), findings: parts.findings, content: parts.content.join('\n\n'), constraints: parts.constraints.join(' ') }, signals, ...(out === outside ? { outsideQuotes: true } : {}) };
}

// ---------- a request for one of Stardust's own tools ----------
// The tools a part of the page is handed to (ctx.tools: [{ id, name }], the ones this Stardust has: its add-ons name them; Figma is the
// open-source one). A request that asks to go on in such a tool ("adjust in figma", "open this in Figma", "figma", "can I edit it in
// Figma?") is that tool's, said or done by the overlay; a request that only speaks of the tool (a file or a design from it to follow, a
// link to it, something to copy "from" it or to make "like" it) is a change as any other.
const esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// working on it there (in, with, using the tool), or taking it there (to, into the tool)
const WORK_VERB = '(?:open|adjust|edit|tweak|refine|polish|fine-?tune|tune|change|fix|redo|continue|finish|work(?:ing)? on|do|design)';
const MOVE_VERB = '(?:open|take|send|export|copy|paste|move|bring|push|hand(?: (?:it|this|that)(?: part)? (?:off|over))?|go|switch|jump|get)';
const HAND_LEAD = "(?:please\\s+|ok(?:ay)?,?\\s+|now\\s+|then\\s+)*(?:(?:can|could|would|will|may|shall|should) (?:you|i|we)\\s+|how (?:do|can|could|would) (?:i|we|you)\\s+|let me\\s+|let'?s\\s+|i(?:'d| would) (?:like|love|prefer) to\\s+|i(?:'ll| will| want to| need to| wanna)\\s+|i'?m going to\\s+)?(?:just\\s+|rather\\s+|quickly\\s+)?";
// what may follow the tool's name in such a request: its end, or a reason or a politeness (never more of a sentence about the tool)
const HAND_END = "(?=\\s*(?:$|[.,;:!?]|\\b(?:so|and|to|for|instead|please|now|then|because|where|when|myself|directly|first)\\b))";
export function toolAsked(text, tools = []) {
  // (words in quotes are content to put on the page, not a request)
  const t = String(text || '').replace(/["“][^"”]*["”]|‘[^’]*’/g, ' ').replace(/\s+/g, ' ').trim(); if (!t || t.length > 200) return null;
  for (const tool of (Array.isArray(tools) ? tools : []).slice(0, 8)) { const n = esc(tool?.name || ''); if (!n || !tool.id) continue; const N = `(?:the\\s+)?${n}(?:\\s+(?:tool|app|plugin|plug-in|desktop|button))?`;
    if (!new RegExp(`\\b${n}\\b`, 'i').test(t)) continue;
    // spoken of, not asked for: something from it, like it, a file or a link of it, to match it
    if (new RegExp(`\\b(?:from|like|as in|match(?:es|ing)?|follow(?:s|ing)?|per|according to|based on)\\s+(?:(?:the|my|our|this|that|a)\\s+)?(?:[a-z-]+\\s+){0,2}${n}\\b|\\b${n}\\s+(?:file|design|designs|mock-?ups?|mocks?|frames?|links?|comps?|exports?|screenshots?|tokens?|variables|library|styles?|specs?|prototype)\\b|${n}\\.com|https?://`, 'i').test(t)) continue;
    // the tool alone ("figma", "in figma please", "use Figma", "to Figma"), or a verb of working on it there ("adjust in figma", "open this in Figma")
    const alone = new RegExp(`^(?:please\\s+)?(?:(?:in|into|to|with|via|use|using|try|open|launch|start)\\s+)?${N}(?:\\s+(?:please|instead|now|then|here|for this|for that))*[\\s.!?]*$`, 'i');
    const work = new RegExp(`^${HAND_LEAD}${WORK_VERB}\\b[^.?!]{0,70}?\\b(?:in|inside|with|using|via)\\s+${N}${HAND_END}`, 'i');
    const move = new RegExp(`^${HAND_LEAD}${MOVE_VERB}\\b[^.?!]{0,70}?\\b(?:to|into|over to|in|inside)\\s+${N}${HAND_END}`, 'i');
    if (alone.test(t) || work.test(t) || move.test(t)) return { id: String(tool.id).slice(0, 30), name: String(tool.name).slice(0, 30) }; }
  return null; }
// the tools this request may name: the caller's (the overlay's add-ons), checked; none given, none
export const toolsOf = (list) => (Array.isArray(list) ? list : []).filter((x) => x && /^[a-z0-9-]{1,30}$/.test(x.id || '') && /^[A-Za-z0-9][A-Za-z0-9 .+-]{0,29}$/.test(x.name || '')).slice(0, 8).map((x) => ({ id: x.id, name: x.name }));

// ---------- the rules ----------
// a new page's path from the request's words ("a page for the spring campaign" → /spring-campaign), under the page it was asked on
export const slugOf = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\b(a|an|the|new|landing|page|for|about|our|of|make|create|build|add|write|me|with|on)\b/g, ' ').replace(/[^a-z0-9]+/g, '-').split('-').filter(Boolean).slice(0, 5).join('-') || 'new-page';
const under = (base, slug) => `${base && base !== '/' ? base.replace(/\/+$/, '') : ''}/${slug}`;
// the act: the output, what goes to it (the words, the parts), and what was assumed (said to the creator, and undoable: every output is a
// draft). An assumption is said only where a rule chose for the creator (an earlier answer reused, a count they did not name, the design
// system made on this page first); a clear request, made as asked, has none.
const act = (output, input, scope, extra = {}, assumed = []) => ({ act: { output, text: input.text, parts: input.parts, ...extra, assumed: assumed.filter(Boolean) } });
// one question: a key (its kind where it was asked: the memory's), one sentence, options with their acts, the likely one first
const ask = (key, says, options) => ({ ask: { key, says, options: options.slice(0, 4).map((o, i) => ({ ...o, id: o.id || `o${i + 1}`, likely: i === 0 })) } });

// The rules, in order; each { id, when(input, scope, ctx) → bool, then(input, scope, ctx) → { act } | { ask } }. ctx: { unread: [paths the site
// does not have], base: the page's path }. Written as a table so the tests read like it (designer.test.mjs, intake.test.mjs).
export const RULES = [
  { id: 'tool', says: 'One of Stardust\'s own tools asked for by name (go on in Figma): that tool, opened on the part or pointed to; never left to the model, which has no such tool.',
    // (asked with no part pointed at, the page sent: the part its words name, found in code, is where the tool opens)
    when: (i, s, c) => !!toolAsked(i.text, c.tools), then: (i, s, c) => { const t = toolAsked(i.text, c.tools); return act('tool', i, s, { tool: t.id, name: t.name, ...((!s.selected && c.part?.one && partAct(c.part.one)) || {}) }); } },
  { id: 'define', says: 'Asked what to improve, or data brought with no intent: the opportunities its findings show, for the creator to choose from.',
    when: (i, s) => (i.signals.define || i.signals.dataOnly) && s.where !== 'board-block' && s.where !== 'board-system' && s.where !== 'comment', then: (i, s) => act('define', i, s) },
  { id: 'question', says: 'A question, not a request: answered where it was asked, nothing changes.',
    when: (i) => i.signals.question, then: (i, s) => act('answer', i, s) },
  { id: 'unread', says: 'A page of the site it cannot read: asked which one, or go on without it.',
    when: (i, s, c) => (c.unread || []).length > 0,
    then: (i, s, c) => ask('unread', `I cannot read ${c.unread[0]} on this site. Which page did you mean?`, [...(c.near || []).slice(0, 2).map((p) => ({ title: p, sub: 'Use this page', again: true, fix: { path: c.unread[0], to: p } })), { id: 'without', title: 'Go on without it', sub: 'Use what this page has', again: true }]) },
  { id: 'project', says: 'On a redesign project\'s board, a request is for its draft design system (design-system reach): written into the draft.',
    when: (i, s) => s.where === 'board-system', then: (i, s) => act('design-system', i, s, { draft: s.project || null }) },
  { id: 'new-page', says: 'A new page asked for: made where its path says; with no path, asked where (a suggested path first).',
    when: (i) => i.signals.newPage,
    then: (i, s, c) => (i.signals.path ? act('new-page', i, s, { path: i.signals.path })
      : ask('new-page-path', 'Where should the new page go?', [{ title: under(c.base, slugOf(i.parts.intent || i.text)), sub: 'Under this page', act: { output: 'new-page', path: under(c.base, slugOf(i.parts.intent || i.text)) } }, { title: `/${slugOf(i.parts.intent || i.text)}`, sub: 'At the top of the site', act: { output: 'new-page', path: `/${slugOf(i.parts.intent || i.text)}` } }])) },
  { id: 'new-block', says: 'A new block asked for: made on its board.',
    when: (i) => i.signals.newBlock, then: (i, s) => act('block', i, s, { fresh: true }) },
  { id: 'named-block', says: 'One of the site\'s blocks named, with words for every page that uses it: a change of that block, on its board.',
    when: (i, s, c) => !!namedBlock(i.text, c.blocks, i.outsideQuotes), then: (i, s, c) => act('block', i, s, { block: namedBlock(i.text, c.blocks, i.outsideQuotes), named: true }) },
  { id: 'board-block', says: 'On a block\'s board, a request is about that block (its looks, its directions).',
    when: (i, s) => s.where === 'board-block', then: (i, s) => act('block', i, s, { block: s.selected?.name || null }) },
  { id: 'competing', says: 'Two intents in one request, leading to different pages: asked which, or both as variants (likely).',
    when: (i) => !!i.signals.competing,
    then: (i, s) => { const [a, b] = i.signals.competing; return ask('competing', `${cap(a)}, or ${b}?`, [{ title: 'Both, as two variants', sub: 'To compare them', act: { output: 'variants', n: 2 } }, { title: cap(a), sub: 'One draft', act: { output: s.selected?.kind === 'element' ? 'element' : 'changed-page', intent: a } }, { title: cap(b), sub: 'One draft', act: { output: s.selected?.kind === 'element' ? 'element' : 'changed-page', intent: b } }]); } },
  { id: 'variants', says: 'Variants asked for (a count, or the word): made as drafts of the page (or of the variant selected).',
    when: (i) => i.signals.variants || i.signals.n != null, then: (i, s) => act('variants', i, s, { n: i.signals.n, from: s.selected?.kind === 'variant' ? s.selected.id : null }, [i.signals.n ? '' : 'one variant for each intent in what you gave']) },
  { id: 'system', says: 'The site\'s design system named (tokens, every page): for the redesign project open, written into its draft; else made for every page, in the site\'s shared styles, this page first.',
    when: (i) => i.signals.system, then: (i, s) => (s.project ? act('design-system', i, s, { draft: s.project }, ['for the redesign you have open: written into its draft design system, the site untouched'])
      : act('design-system', i, s, { via: 'comment' }, ['made on this page first: its card takes it to every block of its kind; the design system itself is changed with the redesign project'])) },
  { id: 'element', says: 'A part of the page pointed at (a comment, a selection): the change is for it.',
    when: (i, s) => s.where === 'comment' || s.selected?.kind === 'element', then: (i, s) => act('element', i, s, { selector: s.selected?.selector || null }) },
  { id: 'explore', says: 'Exploring on the page (try, ideas, what if) with no count: variants or one change is the creator\'s call; asked once, then remembered.',
    when: (i) => i.signals.explore,
    then: (i, s) => ask('explore', 'Variants of this page to compare, or one change to the page itself?', [{ title: 'Three variants', sub: 'To compare them', act: { output: 'variants', n: 3 } }, { title: 'Change this page', sub: 'One draft', act: { output: 'changed-page' } }]) },
  { id: 'variant', says: 'A change asked of a variant selected on the page\'s board: a variant of it (a changed page is of the page itself).',
    when: (i, s) => s.selected?.kind === 'variant', then: (i, s) => act('variants', i, s, { n: 1, from: s.selected.id }) },
  { id: 'part', says: 'At full size, nothing selected, and the words name one part of the page (the page was sent): the change is for that part, pointed at; two to four that fit: asked which.',
    when: (i, s, c) => s.where === 'page' && !s.selected && !!((c.part?.one && partAct(c.part.one)) || c.part?.many?.length >= 2),
    then: (i, s, c) => (c.part.one ? act('element', i, s, partAct(c.part.one)) : whichPart(c.part)) },
  { id: 'page', says: 'Otherwise a change to the page: one draft of it (a changed page, on the page\'s board).',
    when: () => true, then: (i, s) => act('changed-page', i, s) },
];
const cap = (x) => (x ? x[0].toUpperCase() + x.slice(1) : x);
// A part found from the request's words (place.mjs partOf in code, part.mjs locatePart with a small call), as what an act carries: where
// it is, what it is called, the words that named it, the others that could be meant (for "Not this part?"), and the one move that points
// at it. A part that cannot be pointed at (no selector the list of moves takes) is no part: null.
// (its label and the words that named it are drawn by the card: plain text, no control or direction characters, no angle brackets)
const drawn = (x, n) => clip(String(x ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2028\u2029\u2066-\u2069<>]/g, ' ').replace(/\s+/g, ' ').trim(), n);
export function partAct(one) { const sels = (Array.isArray(one?.selectors) ? one.selectors : []).filter((x) => typeof x === 'string' && x).slice(0, 12);
  // (several like pieces are one part: its place is the first of them, as a comment on several parts has it)
  const mv = moveOf({ move: 'point', selector: sels.length > 1 ? sels[0] : one?.selector }); if (!mv) return null;
  return { selector: mv.selector, ...(sels.length > 1 ? { selectors: sels } : {}), part: { label: drawn(one.label, 80), by: 'words', words: drawn(one.words, 120), others: (Array.isArray(one.others) ? one.others : []).slice(0, 3).map((o) => ({ label: drawn(o.label, 80), selectors: (o.selectors || [o.selector]).filter(Boolean).slice(0, 12) })) }, moves: [mv] }; }
// what act or ask answers for a part a model found (rule: 'part'), and for a request whose words name a thing that is not found
export const foundPart = (input, one) => { const p = partAct(one); return p ? { act: { output: 'element', text: input.text, parts: input.parts, ...p, assumed: [] }, rule: 'part' } : null; };
export const POINT_SAYS = 'Point at the part, or say where it is.';
// Several parts fit the words: one question, the candidates lettered (the overlay letters them on the page too); an option that holds
// the others ("Every title on the page") comes last and has no outline of its own. The answer is run by the overlay, from the option's act.
export function whichPart(part) { const list = [...part.many, ...(part.all ? [part.all] : [])].slice(0, 4); const other = (c) => ({ label: c.label, selectors: c.selectors || [c.selector] });
  return ask('which-part', part.says ? `Which ${part.says}?` : 'Which part?', list.map((c, n) => ({ title: drawn(c.title || c.label, 80), sub: drawn(c.sub, 140), letter: 'ABCD'[n], ...(c.holds ? { holds: true } : {}),
    act: { output: 'element', ...partAct({ ...c, words: part.words, others: part.many.filter((x) => x !== c).map(other) }) } })).filter((o) => o.act.selector)); }
// an existing block of the site named ("the cards block", "the discover more block") with words for its every use ("everywhere", "on every
// page", "wherever it is used", "all of them"): that block. ctx.blocks: the site's block names (its map). A new block is the rule above's
const BLOCK_REACH = /\beverywhere\b|\b(?:on|across|in) (?:every|each|all(?: the)?) pages?\b|\ball (?:the )?pages\b|\bwherever (?:it(?:'s| is)|they(?:'re| are)) used\b|\b(?:every|each|all(?: the)?) (?:instances?|ones?|of them)\b|\bsite-?wide\b/i;
// (outsideQuotes: read outside the quoted words, where "everywhere" in a heading's own words is no reach; without it, the whole)
export function namedBlock(text, blocks = [], outsideQuotes = false) { const t = outsideQuotes === true ? outside(text) : String(text || ''); if (!BLOCK_REACH.test(t) || NEW_BLOCK.test(t)) return null;
  for (const b of [...(blocks || [])].sort((x, y) => y.length - x.length)) { const words = b.replace(/-/g, '[ -]'); if (new RegExp(`\\b${words}\\s+blocks?\\b`, 'i').test(t)) return b; } return null; }

// The decision for one input: the first rule that applies. answers: the creator's earlier answers by question key (memory), given as
// { [key]: { id, title, act } }: a question asked before is not asked again; its answer's act is taken, and said. A question's key may also
// be answered now (answer: { key, id }), from the options it offered.
export function decide(input, scope = {}, ctx = {}) {
  for (const r of RULES) { if (!r.when(input, scope, ctx)) continue; const out = r.then(input, scope, ctx);
    if (out.ask) { const now = ctx.answer?.key === out.ask.key ? out.ask.options.find((o) => o.id === ctx.answer.id) : null; const before = !now && REMEMBERED.has(out.ask.key) ? ctx.answers?.[out.ask.key] : null;
      const pick = now || (before && out.ask.options.find((o) => o.id === before.id || o.title === before.title));
      if (pick) return fromOption(pick, input, scope, ctx, { rule: r.id, key: out.ask.key, remembered: !now, question: out.ask.says });
      return { ...out, rule: r.id }; }
    return { ...out, rule: r.id }; }
  return null;
}
// the questions whose answer holds the next time (the kind of request, where it was asked); a path or a page that could not be read is asked
// each time
export const REMEMBERED = new Set(['explore']);
function fromOption(o, input, scope, ctx, { rule, key, remembered, question }) {
  // (a page that could not be read: the one meant put in its place, or none; then the rules again)
  if (o.again) { const text = o.fix ? input.text.split(o.fix.path).join(o.fix.to) : input.text; const again = decide(o.fix ? readInput({ text, outsideQuotes: input.outsideQuotes }) : input, scope, { ...ctx, unread: [], answer: null });
    return { ...again, answered: { key, id: o.id, title: o.title, question, remembered } }; }
  const a = o.act || { output: 'changed-page' }; const said = remembered ? `as you chose before ("${o.title}")` : '';
  const ins = a.intent ? { ...input, text: `${input.text} (The creator chose: ${a.intent}.)`, parts: { ...input.parts, intent: a.intent } } : input;
  const r = act(a.output, ins, scope, { ...(a.n ? { n: a.n } : {}), ...(a.path ? { path: a.path } : {}), ...(a.part ? { selector: a.selector, ...(a.selectors ? { selectors: a.selectors } : {}), part: a.part, moves: a.moves } : {}) }, [said]); return { ...r, rule, answered: { key, id: o.id, title: o.title, question, remembered } };
}

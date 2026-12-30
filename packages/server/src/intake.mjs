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

export const OUTPUTS = ['define', 'answer', 'element', 'changed-page', 'variants', 'new-page', 'block', 'design-system', 'tool', 'go', 'bring-data'];
export const WHERE = ['page', 'board-page', 'board-block', 'board-system', 'comment'];
const clip = (s, n = 400) => String(s ?? '').slice(0, n);
const NUMBERS = ['', 'one', 'two', 'three', 'four', 'five', 'six'];
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, a: 1, an: 1 };

// ---------- reading the input ----------
// ("take" is a word for a variant only as a noun, by its count: "three takes", "another take"; in "these three cards take too much room" and "the
// title takes two lines" it is what they do)
const TAKES = String.raw`(?:(?<=\b(?:an?|one|another|1)\s+(?:[a-z-]+\s+){0,2})take|(?<=\b(?:[2-9]|two|three|four|five|six|some|few|several|different|more|new|fresh)\s+(?:[a-z-]+\s+){0,2})takes)\b(?!\s+(?:\d|an?|the|this|that|its?|too|so|up|off|out|over|away|all|more|less|most|much|long|one|two|three|half|place|you|us|me|them|people|visitors)\b)`;
const VARIANTS = new RegExp(String.raw`\b(?:variants?|versions?|alternatives?|options|${TAKES}|explorations?|a\/b(?: test)?)\b`, 'i');
const COUNTED = (more = '') => new RegExp(String.raw`\b(\d|one|two|three|four|five|six|an?)\s+(?:[a-z-]+\s+){0,2}(?:variants?|${more}versions?|alternatives?|options|${TAKES}|explorations?)\b`, 'i');
const COUNT = COUNTED();
// the ones that are there already ("these three options are too close together"): with a part pointed at, words about it, not a request for some
const THERE = new RegExp(String.raw`\b(?:the|these|those|this|that|both|all|its|their)\s+(?:(?:\d|one|two|three|four|five|six)\s+)?(?:[a-z-]+\s+)?(?:variants?|variations?|versions?|alternatives?|options|takes?|explorations?)\b`, 'gi');
const EXPLORE = /\b(try|trying|explore|ideas?|what if|different ways?|play with|experiment|options for)\b/i;
const NEW_PAGE = /\b(?:new|landing)\s+page\b|\b(?:create|make|build|add|write)\s+(?:me\s+)?an?\s+(?:[a-z-]+\s+){0,3}page\b/i;
const NEW_BLOCK = /\b(?:new|another)\s+block\b|\b(?:create|make|build|design)\s+an?\s+(?:[a-z-]+\s+){0,3}block\b/i;
const SYSTEM = /\bdesign system\b|\btokens?\b|\bsite-?wide\b|\b(?:on |across )?(?:every|each) pages?\b|\ball(?: the)? pages\b|\beverywhere on the site\b|\bacross the site\b/i;
// (the next interface's: "variation" too; and what it is asked to change, from the part of the sentence that asks: "now that you can see the design
// system, build …" and "in line with the design system" only speak of it)
const VARIATION = /\bvariations?\b/i;
const COUNT_NX = COUNTED('variations?|');
const LEAD_IN = /^(?:and |but |so |ok(?:ay)?,? )?(?:now that|since|because|as|given that|seeing that|if|when|after|once|while)\b[^,;]*[,;]\s*/i;
const REASON = /[,;]?\s+(?:because|since|now that|so that|as (?:you|we|it|they))\b.*$/i;
const OF_SYSTEM = /\b(?:follow(?:s|ing)?|match(?:es|ing)?|per|within|according to|in line with|consistent with|respect(?:s|ing)?|with|based on|keep(?:ing)? to|stick(?:ing)? to|us(?:e|ing)|as in|like|see|read|know|from)\s+(?:(?:the|our|my|this|its|your|site's)\s+)*design system\b/gi;
const systemAsked = (a) => sentencesOf(a).map((s) => s.replace(LEAD_IN, '').replace(REASON, '').replace(/\b(?:git ?hub|access|api|sign-in)\s+tokens?\b/gi, ' '))
  .some((s) => SYSTEM.test(/\b(?:remove|delete|drop|take)\b[^,;]*\bfrom\b/i.test(s) ? s : s.replace(OF_SYSTEM, ' ')));
// usage data the words rest on, by name
const DATA = /\b(?:usage|visitors?'?s?|traffic|analytics|audience)\s+(?:data|numbers|figures|stats|statistics|reports?)\b|\banalytics\b|\b(?:the|this|these|our|my|your)\s+data\b|\bdata (?:i|we)\b/i;
const AUDIENCES = /\b(?:audiences?|visitor groups?|groups? of visitors|segments?|personas?)\b/i;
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
const sentencesOf = (t) => String(t || '').replace(/\r/g, '').split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean);
// a pasted table: three lines or more cut the same way (tabs, pipes, or commas)
const tableOf = (t) => { const ls = String(t || '').split('\n').filter((l) => l.trim()); for (const sep of ['\t', '|', ',']) { const rows = ls.filter((l) => l.split(sep).length >= 3); if (rows.length >= 3) return rows.join('\n'); } return ''; };
// two intents joined by "or" in one request ("calmer or more playful"), not a count ("one or two") nor a choice of words to keep
const competingOf = (s) => { const m = /^(?:please\s+)?(?:make|let|give|go|have)\b(.*?)\b(\w[\w\s-]{1,40}?)\s+or\s+(?:a\s+|an\s+)?((?:more\s+|less\s+)?\w[\w\s-]{1,40}?)[.!?]?$/i.exec(s.trim());
  if (!m || /\b(one|two|three|\d)\s+or\b/i.test(s) || VARIANTS.test(s)) return null; return [`${m[1]} ${m[2]}`.trim(), m[3].trim()].map((x) => x.replace(/^(it|the page|this)\s+/i, '').trim()); };

// What the creator gave, read: { text, parts: { intent, findings: [], content, constraints }, signals: { n, variants, explore, newPage, path,
// newBlock, system, question, competing, links, paths, table, files } }. refs: the files given, each { id, as: 'content' | 'evidence' }.
// outsideQuotes: what is asked is read from the words outside "…" (what is quoted is content: a heading's new words may well be "Three
// versions of calm"); paths, links and the content stay read from the whole
// (a " after a digit is an inch; a single quote is one only where it opens after a space and closes before a space or a stop: don't, visitors')
const QUOTES = /„[^“”"]*[“”"]|«[^»]*»|(?:(?<!\d)"|“)[^"”]*["”]|(?<=^|[\s(])(?:'(?!\d0s\b)|‘)(?=\S)(?:(?!['’](?=[\s.,;:!?)]|$))[^\n])+['’](?=[\s.,;:!?)]|$)/g;
const outsideOf = (t) => t.replace(QUOTES, ' ').replace(/\s+/g, ' ').trim() || t;
export function readInput({ text = '', refs = [], outsideQuotes = false } = {}) {
  const t = clip(text, 4000).trim(); const table = tableOf(t); const body = table ? t.replace(table, ' ').trim() : t; const a = outsideQuotes ? outsideOf(t) : t;
  const parts = { intent: [], findings: [], content: [], constraints: [] };
  for (const s of sentencesOf(body)) { if (CONSTRAINT.test(s) && !/^(make|change|add)\b/i.test(s)) parts.constraints.push(s); else if (FINDING.test(s) && !DOING.test(s)) parts.findings.push(s); else parts.intent.push(s); }
  const quoted = [...t.matchAll(QUOTED)].map((m) => m[1]); if (quoted.length) parts.content.push(...quoted.map((q) => `"${q}"`)); if (table) parts.content.push(table);
  const first = sentencesOf(a)[0] || ''; const c = (outsideQuotes ? COUNT_NX : COUNT).exec(a); const files = (Array.isArray(refs) ? refs : []).slice(0, 20);
  const pathFor = NEW_PAGE.test(a) ? ([...t.matchAll(PATHS)].map((m) => m[1].toLowerCase().replace(/\/+$/, ''))[0] || null) : null;
  const some = a.replace(THERE, ' '); const signals = { n: c ? Math.min(6, Math.max(1, Number(c[1]) || NUM[c[1].toLowerCase()] || 1)) : null, variants: VARIANTS.test(a) || (outsideQuotes && VARIATION.test(a)), explore: EXPLORE.test(a) && !c,
    fresh: VARIANTS.test(some) || (outsideQuotes && VARIATION.test(some)) || (outsideQuotes ? COUNT_NX : COUNT).test(some),
    newPage: NEW_PAGE.test(a) && !/\bvariants? of (?:this|the) page\b/i.test(a), path: pathFor, newBlock: NEW_BLOCK.test(a), system: outsideQuotes ? systemAsked(a) : SYSTEM.test(a), ...(outsideQuotes ? { data: DATA.test(a), audiences: AUDIENCES.test(a) } : {}),
    question: (a.endsWith('?') || ASKING.test(first)) && !/^what if\b/i.test(first) && !POLITE.test(first) && !(DOING.test(first) && /^(should|can|could)\b/i.test(first)) && !c,
    competing: sentencesOf(outsideQuotes ? outsideOf(body) : body).map(competingOf).find(Boolean) || null, links: [...t.matchAll(LINKS)].map((m) => m[0]).slice(0, 6),
    define: DEFINE.test(a), dataOnly: !parts.intent.length && (parts.findings.length > 0 || !!table || files.filter((r) => r?.as !== 'content').length > 0),
    paths: [...t.matchAll(PATHS)].map((m) => m[1].toLowerCase().replace(/\/+$/, '')).filter((p) => p && p !== pathFor).slice(0, 6), table: !!table,
    files: { content: files.filter((r) => r?.as === 'content').length, evidence: files.filter((r) => r?.as !== 'content').length } };
  return { text: t, ...(outsideQuotes ? { outside: a } : {}), parts: { intent: parts.intent.join(' '), findings: parts.findings, content: parts.content.join('\n\n'), constraints: parts.constraints.join(' ') }, signals };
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

// ---------- words that only ask to go somewhere (the next interface: outsideQuotes) ----------
// "open this block in the canvas", "show me the board", "go to the design system", "open /pricing": the place, as a move (moves.mjs) the interface
// makes at once. The whole request is such a sentence, or it is none: "open the menu by default" and "show the prices on the cards" are
// changes. where, selected: decide's scope; blocks: the site's block names. { move } a place known here; { block: name } a block the words name
// that the site's map does not have (the interface looks on the page); { pick: true }: "this block" with none pointed at
const GO_LEAD = "(?:please\\s+|ok(?:ay)?,?\\s+|now,?\\s+|then\\s+)*(?:(?:can|could|would|will) you\\s+|(?:can|could|may) (?:i|we)\\s+|let me\\s+|let'?s\\s+|i(?:'d| would) like to\\s+|i want to\\s+)?(?:please\\s+)?(?:just\\s+)?";
const GO_TO = "(?:go|take me|bring me|switch|jump|get me)(?:\\s+back)?\\s+to|back to";
const GO = new RegExp(`^${GO_LEAD}(${GO_TO}|open(?: up)?|show(?: me)?|see|view|display)\\s+(.{1,80}?)(?:\\s+(?:please|now|again|instead))*[\\s.!?]*$`, 'i');
export function goAsked(text, { where = 'page', selected = null } = {}, blocks = []) { const m = GO.exec(String(text || '').replace(/\s+/g, ' ').trim()); if (!m) return null;
  const to = !/^(?:open|show|see|view|display)/i.test(m[1]); let x = m[2].toLowerCase(); const placed = /\s+(?:in|on|to|into)\s+(?:(?:the|its|a|my|your|stardust)\s+)*(?:own\s+)?(?:canvas|board)$/.exec(x); if (placed) x = x.slice(0, placed.index);
  const full = /\s+(?:at|in) full(?: size| screen)?$/.exec(x); if (full) x = x.slice(0, full.index); const bare = x.replace(/^(?:(?:the|this|that|my|our|its|your)\s+)+/, ''); const view = (v) => ({ move: { move: 'view', view: v } });
  if (/^(?:page'?s?\s+)?(?:canvas|board)$/.test(bare)) return view('board'); if (/^(?:site'?s?\s+)?design system$|^(?:whole\s+)?site$|^all (?:the )?pages$/.test(bare)) return view('site'); if (/^versions?(?: history)?$|^history$/.test(bare)) return { move: { move: 'versions' } };
  if (/^page$/.test(bare)) return view(placed ? 'board' : 'full'); if (full && /^(?:it|this|that)$/.test(x)) return view('full');
  const path = /^(?:(?:the\s+)?page\s+)?(\/[a-z0-9][a-z0-9/_-]*)$/.exec(x); if (path) return { move: { move: 'page', path: path[1].replace(/(.)\/$/, '$1') } };
  const said = /^(.*?)\s*\bblock$/.exec(bare); const name = (said ? said[1] : bare).trim().replace(/[\s_]+/g, '-');
  // (its name alone is a block where a place is meant: "go to …", "… on the board", or said on a board; on the page "open the accordion" may be a change)
  if (name && (blocks || []).includes(name) && (said || placed || to || /^board/.test(where))) return { move: { move: 'block', block: name } };
  // (what is selected: "this block", or "this …" with the canvas named: a word misheard is still the thing pointed at)
  if (/^(?:it|this|that)(?:\s+(?:one|\w+))?$/.test(x) && (said || placed)) { if (selected?.kind === 'element') return { selector: selected.selector || null }; if (['look', 'block', 'direction'].includes(selected?.kind) && /^[a-z][a-z0-9-]{0,59}$/.test(selected.name || '')) return { move: { move: 'block', block: selected.name } };
    return selected ? null : { pick: true }; }
  return said && /^[a-z][a-z0-9-]{0,59}$/.test(name) && !/^(?:new|another|a-new|an?)(?:-|$)/.test(name) ? { block: name } : null; }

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

// What variants are asked of, with a part pointed at (scope.selected: block, its name; whole: the block itself is what was pointed at; label).
// A request means what is selected, unless its words speak of the page. 'block': the block the part is in; 'part': a part in no block, which
// has no board of its own; 'both': the words say this block and the page too; '': the page (or nothing is pointed at). The part pointed at
// goes with the request whatever they say (about: aboutOf)
const ITS_BOARD = /\b(?:in|on)\s+(?:its|the block'?s?)\s+(?:own\s+)?(?:canvas|board)\b/i;
const PAGE_TOO = /\b(?:of|for)\s+(?:this|the|my|our|that)\s+(?:whole\s+|entire\s+|same\s+)?page\b|\bpage\s+variants?\b/i;
const PAGE_SAID = /\b(?:of|for)\s+(?:(?:this|the|my|our|that|these|those)\s+)?(?:whole\s+|entire\s+|same\s+|home\s*|landing\s+)?pages?\b|\bpage\s+(?:variants?|versions?|variations?|drafts?|takes?|options|alternatives?)\b|\b(?:whole|entire)\s+page\b|\b(?:make|change|try|show|redesign|rework|rethink|improve|turn)\s+(?:me\s+)?(?:this|the|my|our)\s+(?:home\s*|landing\s+)?page\b/i;
export function variantsOf(text, sel) { if (!sel?.selector && !sel?.block) return ''; const t = String(text || ''); if (!sel.block) return PAGE_SAID.test(t) ? '' : 'part'; const name = sel.block.split('-').map(esc).join('[ -]').replace(/s$/, '');
  const block = new RegExp(`\\b(?:this|that|the|these|those)\\s+(?:[a-z-]+\\s+){0,2}?(?:blocks?|components?|${name}s?)\\b`, 'i').test(t) || ITS_BOARD.test(t) || (!!sel.whole && /\b(?:of|for|on|to)\s+(?:this|it|that|these|them)\b(?!\s+[a-z]*\s*pages?\b)/i.test(t));
  return block ? (PAGE_TOO.test(t) ? 'both' : 'block') : PAGE_SAID.test(t) ? '' : 'block'; }
const blockWords = (b) => { const w = String(b || '').replace(/-/g, ' '); return cap(w); };
// (a client that does not say what stands outside quotes, the interface before, names no block: a part in none stays the page's there)
const ofSelected = (i, el) => { const of = variantsOf(i.outside ?? i.text, el); return of === 'part' && i.outside === undefined ? '' : of; };
// variants of one of the site's blocks are looks of it, made on its own board, with the part of it that was pointed at
function variantsAct(i, s, el, of, count = i.signals.n) {
  if (of === 'block') return act('block', i, s, { block: el.block, named: true, looks: true, ...(count ? { n: count } : {}), ...(el.whole ? {} : aboutOf(el)) });
  const about = aboutOf(el);
  if (of === 'part' && about.about) about.about.only = true;
  return act('variants', i, s, { n: count, from: s.selected?.kind === 'variant' ? s.selected.id : null, ...about }, [
    of === 'both' ? `both were asked for, new looks of the ${blockWords(el.block)} block and variants of the page: made as variants of the page, with the block's new looks in them`
      : of === 'part' ? 'what you selected is not in a block, so it has no board of its own: made as variants of the page that change only that part'
        : count ? '' : 'one variant for each intent in what you gave']);
}
const aboutOf = (sel) => (sel?.selector ? { about: { selector: sel.selector, ...(sel.block ? { block: sel.block } : {}), ...(sel.label ? { label: sel.label } : {}) } } : {});
// the same, told to who makes it: "this block" in the request is this one, never a guess
export const aboutText = (a) => (a?.selector ? `The creator had pointed at a part of the page when they asked: ${a.block ? `the ${a.block} block` : 'a part'}${a.label ? ` (“${a.label}”)` : ''}, at \`${a.selector}\`. “This block”, “this part”, “it” in the request are that one: never guess another.${a.only ? ' The variants are of that part alone: each shows it another way, and every other part of the page stays as it is.' : ''}` : '');
export const aboutFrom = (a) => (a && typeof a === 'object' && typeof a.selector === 'string' && a.selector.trim() ? { selector: clip(a.selector, 300), ...(/^[a-z][a-z0-9-]{0,59}$/.test(a.block || '') ? { block: a.block } : {}), ...(typeof a.label === 'string' && a.label.trim() ? { label: clip(a.label.replace(/\s+/g, ' ').trim(), 120) } : {}), ...(a.only === true ? { only: true } : {}) } : null);

// The rules, in order; each { id, when(input, scope, ctx) → bool, then(input, scope, ctx) → { act } | { ask } }. ctx: { unread: [paths the site
// does not have], base: the page's path, part: what the words name on the page (place.mjs partOf), when the page came with the request }. Written as a table so the tests read like it (designer.test.mjs, intake.test.mjs).
export const RULES = [
  { id: 'tool', says: 'One of Stardust\'s own tools asked for by name (go on in Figma): that tool, opened on the part or pointed to; never left to the model, which has no such tool.',
    when: (i, s, c) => !!toolAsked(i.text, c.tools), then: (i, s, c) => { const t = toolAsked(i.text, c.tools); return act('tool', i, s, { tool: t.id, name: t.name, ...(c.part?.one && !s.selected ? found(c.part.one, c.part) : {}) }); } },
  { id: 'go', says: 'Words that only ask to go somewhere (a block\'s board, the page\'s, the site, a page): the place, at once; nothing is made.',
    when: (i, s, c) => i.outside !== undefined && !(c.unread || []).length && !!goAsked(i.text, s, c.blocks), then: (i, s, c) => act('go', i, s, goAsked(i.text, s, c.blocks)) },
  { id: 'define', says: 'Asked what to improve, or data brought with no intent: the opportunities its findings show, for the creator to choose from.',
    when: (i, s) => (i.signals.define || i.signals.dataOnly) && s.where !== 'board-block' && s.where !== 'board-system' && s.where !== 'comment', then: (i, s) => act('define', i, s) },
  { id: 'question', says: 'A question, not a request: answered where it was asked, nothing changes.',
    // (on a new block's board, while nothing is on it, words describe the block to make ("How to begin: four steps"): only a question mark asks)
    when: (i, s) => i.signals.question && !(s.empty && !/\?["'”’)\s]*$/.test(i.text)), then: (i, s) => act('answer', i, s) },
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
    when: (i) => i.signals.newBlock, then: (i, s) => act('block', i, s, { fresh: true, ...aboutOf(s.selected?.kind === 'element' ? s.selected : null) }) },
  { id: 'named-block', says: 'One of the site\'s blocks named, with words for every page that uses it: a change of that block, on its board.',
    when: (i, s, c) => !!namedBlock(i.outside ?? i.text, c.blocks), then: (i, s, c) => act('block', i, s, { block: namedBlock(i.outside ?? i.text, c.blocks), named: true }) },
  { id: 'board-block', says: 'On a block\'s board, a request is about that block (its looks, its directions).',
    when: (i, s) => s.where === 'board-block', then: (i, s) => act('block', i, s, { block: s.selected?.name || null }) },
  { id: 'no-data', says: 'A request that rests on usage data by name, on a page that has none, with none given: asked once, before the run, whether to guess.',
    when: (i, s, c) => !!i.signals.data && !!c.noData && !i.signals.table && !i.signals.files.evidence && !i.signals.files.content && s.where !== 'board-block' && s.where !== 'board-system',
    then: (i) => { const w = i.signals.audiences ? (i.signals.n > 1 ? `${NUMBERS[i.signals.n]} audiences` : 'the audiences') : '';
      return ask('no-data', w ? `This page has no usage data. Guess ${w}, or bring the data first?` : 'This page has no usage data. Go on without it, or bring the data first?', [{ id: 'guess', title: w ? `Guess ${w}` : 'Go on without it', sub: w ? 'From the page itself; said on the card' : 'From the page itself', again: true, noData: w ? 'no usage data on this page: the audiences are guesses' : 'no usage data on this page: made from the page itself' }, { id: 'bring', title: 'Bring the data first', sub: 'Your words wait in the ask', act: { output: 'bring-data' } }]); } },
  { id: 'competing', says: 'Two intents in one request, leading to different pages: asked which, or both as variants (likely).',
    when: (i) => !!i.signals.competing,
    then: (i, s) => { const [a, b] = i.signals.competing; return ask('competing', `${cap(a)}, or ${b}?`, [{ title: 'Both, as two variants', sub: 'To compare them', act: { output: 'variants', n: 2 } }, { title: cap(a), sub: 'One draft', act: { output: s.selected?.kind === 'element' ? 'element' : 'changed-page', intent: a } }, { title: cap(b), sub: 'One draft', act: { output: s.selected?.kind === 'element' ? 'element' : 'changed-page', intent: b } }]); } },
  { id: 'variants', says: 'Variants asked for (a count, or the word): made of what is selected (its block, on its board; a variant), else as drafts of the page.',
    // (with a part pointed at: only where new ones are asked for, never where the words speak of the ones it has)
    when: (i, s) => (s.where === 'comment' || s.selected?.kind === 'element' ? i.signals.fresh : i.signals.variants || i.signals.n != null), then: (i, s) => { const el = s.selected?.kind === 'element' ? s.selected : null; return variantsAct(i, s, el, ofSelected(i, el)); } },
  { id: 'system', says: 'The site\'s design system named (tokens, every page): for the redesign project open, written into its draft; else made for every page, in the site\'s shared styles, this page first.',
    when: (i) => i.signals.system, then: (i, s) => (s.project ? act('design-system', i, s, { draft: s.project }, ['for the redesign you have open: written into its draft design system, the site untouched'])
      : act('design-system', i, s, { via: 'comment' }, ['made on this page first: its card takes it to every block of its kind; the design system itself is changed with the redesign project'])) },
  { id: 'element', says: 'A part of the page pointed at (a comment, a selection): the change is for it.',
    when: (i, s) => s.where === 'comment' || s.selected?.kind === 'element', then: (i, s) => act('element', i, s, { selector: s.selected?.selector || null }) },
  { id: 'explore', says: 'Exploring on the page (try, ideas, what if) with no count: variants or one change is the creator\'s call; asked once, then remembered.',
    // (with a part found in the words: a heading's own "Explore …" is its name, not an exploration)
    when: (i, s, c) => i.signals.explore && (!(c.part?.one || c.part?.many) || EXPLORE.test(String(i.text).replace(/["“][^"”]*["”]/g, ' ').replace(c.part.words || '\u0000', ' '))),
    then: (i, s) => ask('explore', 'Variants of this page to compare, or one change to the page itself?', [{ title: 'Three variants', sub: 'To compare them', act: { output: 'variants', n: 3 } }, { title: 'Change this page', sub: 'One draft', act: { output: 'changed-page' } }]) },
  { id: 'variant', says: 'A change asked of a variant selected on the page\'s board: a variant of it (a changed page is of the page itself).',
    when: (i, s) => s.selected?.kind === 'variant', then: (i, s) => act('variants', i, s, { n: 1, from: s.selected.id }) },
  { id: 'part', says: 'One part of the page named in the words, with nothing pointed at (the page came with the request): that part, pointed at; two to four that fit: asked which.',
    when: (i, s, c) => s.where === 'page' && !s.selected && !!(c.part?.one || c.part?.many),
    then: (i, s, c) => (c.part.one ? act('element', i, s, found(c.part.one, c.part)) : ask('which-part', whichOf(c.part), c.part.many.map((x, k) => ({ title: x.title, sub: x.sub, letter: 'ABCD'[k], ...(x.all ? { all: true } : {}),
      act: { output: 'element', ...found(x, { ...c.part, others: c.part.many.filter((o) => o !== x && !o.all) }) } })))) },
  { id: 'page', says: 'Otherwise a change to the page: one draft of it (a changed page, on the page\'s board).',
    when: () => true, then: (i, s) => act('changed-page', i, s) },
];
// a part found from words (place.mjs partOf, part.mjs): where it is, the words that named it, what else could be meant, and the move that points at it
const found = (x, { words = '', others = [] } = {}) => ({ selector: x.selectors[0], ...(x.selectors.length > 1 ? { selectors: x.selectors } : {}), part: { label: x.label, by: 'words', words, others: others.slice(0, 3).map((o) => ({ label: o.label, selectors: o.selectors })) }, moves: [{ move: 'point', selector: x.selectors[0] }] });
const PIECE_SAYS = { heading: 'title', link: 'link', button: 'button', picture: 'picture' };
const whichOf = ({ many, plural }) => { const k = many.every((x) => x.kind === many[0].kind) ? PIECE_SAYS[many[0].kind] : null; return k ? `Which ${k}${plural ? 's' : ''}?` : 'Which part?'; };
const cap = (x) => (x ? x[0].toUpperCase() + x.slice(1) : x);
// an existing block of the site named ("the cards block", "the discover more block") with words for its every use ("everywhere", "on every
// page", "wherever it is used", "all of them"): that block. ctx.blocks: the site's block names (its map). A new block is the rule above's
const BLOCK_REACH = /\beverywhere\b|\b(?:on|across|in) (?:every|each|all(?: the)?) pages?\b|\ball (?:the )?pages\b|\bwherever (?:it(?:'s| is)|they(?:'re| are)) used\b|\b(?:every|each|all(?: the)?) (?:instances?|ones?|of them)\b|\bsite-?wide\b/i;
export function namedBlock(text, blocks = []) { const t = String(text || ''); if (!BLOCK_REACH.test(t) || NEW_BLOCK.test(t)) return null;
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
  if (o.noData) { const again = decide(input, scope, { ...ctx, noData: false, answer: null }); if (again?.act) again.act.assumed = [...again.act.assumed, o.noData]; return { ...again, answered: { key, id: o.id, title: o.title, question, remembered } }; }
  if (o.again) { const text = o.fix ? input.text.split(o.fix.path).join(o.fix.to) : input.text; const again = decide(o.fix ? readInput({ text, outsideQuotes: input.outside !== undefined }) : input, scope, { ...ctx, unread: [], answer: null });
    return { ...again, answered: { key, id: o.id, title: o.title, question, remembered } }; }
  const a = o.act || { output: 'changed-page' }; const said = remembered ? `as you chose before ("${o.title}")` : '';
  const ins = a.intent ? { ...input, text: `${input.text} (The creator chose: ${a.intent}.)`, parts: { ...input.parts, intent: a.intent } } : input;
  const el = scope.selected?.kind === 'element' ? scope.selected : null; // (both of two ways, as variants: of what is selected)
  const r = a.output === 'variants' && el && ofSelected(input, el) ? variantsAct(ins, scope, el, ofSelected(input, el), a.n) : act(a.output, ins, scope, { ...(a.n ? { n: a.n } : {}), ...(a.path ? { path: a.path } : {}), ...(a.part ? { selector: a.selector, ...(a.selectors ? { selectors: a.selectors } : {}), part: a.part, moves: a.moves } : {}) }, [said]); return { ...r, rule, answered: { key, id: o.id, title: o.title, question, remembered } };
}

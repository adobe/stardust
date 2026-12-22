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
// The define stage (docs/AGENT.md, "The define stage"): opportunities proposed from a page's findings, for the creator to choose, merge,
// reword or drop; the chosen become intents, the dropped declined intents (with why).
//   opportunitiesOf  the page's findings grouped by where they are (a block, else the page) and whom they affect (a group, else everyone);
//                    each opportunity says an intent in plain words, with its findings and their strength, its baseline (a measure today),
//                    a rough size (its share of the visits, the pages it is on) and its reach (the page: the reach the creator is at);
//                    ranked by size times strength, weighted by what earlier changes did (measures.mjs rankByOutcomes). An opportunity
//                    declined before is not proposed again; one already chosen is marked so.
//   decideOf         what the creator chose: one intent → a changed page; several → variants, one for each (competing intents); none → nothing.
// Findings of the page's traffic and flow are context (a baseline, a size), not opportunities; outcomes weigh the ranking.
import { intentId, STOP, SOURCE_KINDS } from './findings.mjs';
import { rankByOutcomes, probeLabel } from './measures.mjs';
import { PAGE_PATH } from './usage.mjs';

const clip = (s, n = 300) => String(s ?? '').slice(0, n);
const pct = (x) => Math.round(x * 100);
const share = (v) => (v != null && Number.isFinite(+v) && +v >= 0 && +v <= 1 ? +v : null);
const STRENGTH = { measured: 4, estimated: 3, reported: 2, assumed: 1 };
const CONTEXT = new Set(['traffic', 'flow', 'outcome']);
export const MAX_OPPORTUNITIES = 8;
// an opportunity's id: where and for whom (the same page read again gives the same ids, so a declined one stays declined)
export const opportunityId = (pid, block, who) => intentId('opportunity', pid, block || 'page', who || 'everyone');

// A block's reach (a usage read's finding: how many views saw it) is what the page is, not something to change. What could be better is
// where visitors stop (findings.mjs: a block far more views see than anything below it, counted at its surest: the fewest that saw the
// block against the most that may have seen what comes next). So nothing is proposed from a number that is only a floor, nor for a block
// with no reading of its own
export const CLIFF = STOP;
const figure = (f, name) => f.numbers?.find((n) => n.name === name && !n.label)?.value;
const cliffOf = (f) => { if (f.kind !== 'reach' || f.source?.kind !== 'optel') return null; const saw = share(figure(f, 'saw')); const below = share(figure(f, 'went on below')); if (saw == null || below == null) return null;
  const most = share(figure(f, 'went on below at most')) ?? below; return saw - most < CLIFF ? null : { saw, below, most, drop: +(saw - most).toFixed(3) }; };
const justReach = (f) => f.kind === 'reach' && f.source?.kind === 'optel' && !cliffOf(f);
// what an opportunity's findings ask for, as an intent in plain words (the creator rewords it)
function intentWords(fs, block, who) {
  const m = (fs.find((f) => cliffOf(f) && f.measure) || fs.find((f) => f.measure))?.measure; const text = fs.map((f) => f.where?.text).find(Boolean); const where = block ? `the ${block} block${text ? ` ("${clip(text, 60)}")` : ''}` : 'the page'; const them = who ? who.toLowerCase().replace(/^visitors /, 'visitors ') : 'visitors';
  if (m?.kind === 'nowhere') return `Clicks in ${where} reach where ${them} meant to go, instead of going nowhere (${m.target || 'its parts'}).`;
  if (m?.kind === 'clicks-to') return `More of ${where}'s clicks${m.device === 'mobile' ? ' on phones' : ''} reach ${m.target || 'its link'}.`;
  const cliff = fs.map(cliffOf).find(Boolean);
  if (cliff) return `More ${them} go on past ${where}: ${pct(cliff.saw)}% see it, ${cliff.most > cliff.below ? `between ${pct(cliff.below)}% and ${pct(cliff.most)}%` : `${pct(cliff.below)}%`} see anything below it.`;
  if (m?.kind === 'fold' || m?.kind === 'reach' || m?.kind === 'after') return `More ${them} see ${where}.`;
  const f = fs[0]; if (!f) return '';
  if (f.kind === 'audience') return `${who || 'This group'} find what they came for on this page${f.numbers?.find((n) => n.name === 'reach its goal')?.target ? ` (${f.numbers.find((n) => n.name === 'reach its goal').target})` : ''}.`;
  if (f.kind === 'friction') return `Remove the friction in ${where}: ${clip(f.says, 140)}`;
  if (f.kind === 'reach') return `More ${them} see and use ${where}.`;
  return `Answer what ${them} say about ${where}: ${clip(f.says, 140)}`;
}
// its size: the share of the page's visits it bears on (a group's share, else a measure's sample over the page's, else the block's reach)
// (with no traffic read, the page's sample is the largest any of its findings counted)
function sizeOf(fs, traffic, widest = null) {
  const views = traffic?.numbers?.find((n) => n.name === 'views'); const total = views?.value ?? null; const sampled = views?.sampled ?? widest;
  const who = fs.map((f) => share(f.who?.share)).find((x) => x != null); const cliff = fs.map(cliffOf).find(Boolean); const reach = cliff ? cliff.drop : fs.find((f) => f.kind === 'reach')?.numbers?.find((n) => n.name === 'saw')?.value;
  const m = fs.find((f) => f.measure?.sampled)?.measure; const bySample = m && sampled ? Math.min(1, m.sampled / sampled) : null;
  const visits = who ?? share(reach) ?? bySample ?? null;
  return { visits, ...(visits != null && total ? { views: Math.round(visits * total) } : {}), pages: 1 };
}

// The opportunities of a page, ranked. findings: the page's (any source); outcomes: findings of kind outcome (earlier changes measured);
// intents: the page's intents as kept (a declined one's opportunity is left out; a chosen one is marked). Each: { id, says, where: { page,
// block }, who: { label, share }, findings: [{ id, kind, says, strength }], strength, baseline: { label, now } | null, size: { visits, views,
// pages }, reach, score, chosen }.
export function opportunitiesOf(findings = [], { pid = '', page = '/', outcomes = [], intents = [], max = MAX_OPPORTUNITIES } = {}) {
  const all = (findings || []).filter(Boolean); const traffic = all.find((f) => f.kind === 'traffic'); const widest = Math.max(0, ...all.map((f) => Number(f.measure?.sampled) || 0)) || null;
  const declined = new Set(intents.filter((i) => i.status === 'declined').map((i) => i.id)); const chosen = new Set(intents.filter((i) => i.status === 'chosen' || i.status === 'done').map((i) => i.id));
  const groups = new Map();
  // (a reading with nothing in it, a block nobody is recorded to have seen or clicked, is not proposed)
  const empty = (f) => f.kind === 'reach' && !(f.numbers || []).some((n) => Number(n.value) > 0);
  for (const f of all) { if (CONTEXT.has(f.kind) || empty(f)) continue; const block = f.where?.block || f.measure?.locate?.block || ''; const who = f.who?.label || '';
    // a finding about a group with no place (an audience) is its group's; one about a place with no group, everyone's there
    const k = `${block}\u0000${who}`; if (!groups.has(k)) groups.set(k, { block, who, fs: [] }); groups.get(k).fs.push(f); }
  const out = [];
  for (const { block, who, fs } of groups.values()) { const id = opportunityId(pid, block, who); if (declined.has(id) || fs.every(justReach)) continue;
    // (where visitors stop comes first: it is what the opportunity says, and as sure as it is)
    const ordered = [...fs].sort((a, b) => (cliffOf(b) ? 1 : 0) - (cliffOf(a) ? 1 : 0) || (STRENGTH[b.strength] || 0) - (STRENGTH[a.strength] || 0)); const best = ordered[0];
    const m = (ordered.find((f) => cliffOf(f) && f.measure) || ordered.find((f) => f.measure))?.measure; const size = sizeOf(ordered, traffic, widest);
    const at = ordered.find((f) => f.where?.text || f.where?.selector)?.where || {};
    out.push({ id, says: intentWords(ordered, block, who), where: { page, ...(block ? { block } : {}), ...(at.text ? { text: clip(at.text, 120) } : {}), ...(at.selector ? { selector: clip(at.selector, 300) } : {}) }, ...(who ? { who: { label: who, ...(size.visits != null && fs.some((f) => f.who?.share != null) ? { share: size.visits } : {}) } } : {}),
      findings: ordered.slice(0, 6).map((f) => ({ id: f.id, kind: f.kind, says: clip(f.says, 240), strength: f.strength })), strength: best.strength,
      baseline: m ? { label: probeLabel({ kind: m.kind, locate: m.locate || {}, target: m.target, device: m.device }), now: share(m.now), measure: m } : null, size, reach: 'page',
      ...(chosen.has(id) ? { chosen: true } : {}),
      // (what rankByOutcomes reads: its share as a group's, its strength, its measure)
      _rank: { who: { share: size.visits ?? 0.1 }, strength: best.strength, measure: m, where: { block } } }); }
  const ranked = rankByOutcomes(out.map((o) => o._rank), outcomes).map((r) => out.find((o) => o._rank === r));
  return ranked.slice(0, max).map(({ _rank, ...o }, i) => ({ ...o, rank: i + 1, score: +((STRENGTH[o.strength] || 1) / 4 * Math.max(o.size.visits ?? 0.1, 0.05)).toFixed(3) }));
}

// What the creator chose (the define stage's answer): the intents chosen, in their order, each { id, says, rests } → the output act or ask
// would pick: one → a changed page; several → variants, one for each (competing intents); none → nothing to make.
export function decideOf(chosen = []) {
  const list = (chosen || []).filter((c) => c?.says); if (!list.length) return null;
  if (list.length === 1) return { output: 'changed-page', text: list[0].says, intents: [list[0].id], findings: list[0].rests || [] };
  return { output: 'variants', n: Math.min(6, list.length), intents: list.map((c) => c.id), findings: [...new Set(list.flatMap((c) => c.rests || []))],
    text: `Make ${Math.min(6, list.length)} variants, one for each of these intents (competing intents, each tried against the original):\n${list.slice(0, 6).map((c, i) => `${i + 1}. ${c.says}`).join('\n')}` };
}
// an opportunity's line for people: who and where, strength, baseline, size
export const opportunityLine = (o) => [o.who?.label, o.where?.block ? `the ${o.where.block} block${o.where.text ? ` ("${o.where.text}")` : ''}` : 'the page', o.strength, o.baseline?.now != null ? `${o.baseline.label}: ${pct(o.baseline.now)}% today` : null, o.size?.visits != null ? `about ${pct(o.size.visits)}% of visits` : null].filter(Boolean).join(' · ');

// ---------- suggested actions (what the define stage shows: what to do, its output and reach, its findings as the why) ----------
// actionsOf   each opportunity as a suggested action: what to do in plain words (does: a request as a person would make it, no figure in
//             it), the figures that say why (because), where it applies on the page, for whom, and the output its words are routed to in
//             advance (route: act or ask's own routing, intake.mjs, given by the caller). A page's open issues (what a reading of the page
//             found, each with the move it suggests) are actions too.
// splitOf     what goes into the page itself and what becomes a variant, for the actions a person ticked, before anything is made:
//             an action for everyone that competes with no other ticked change goes into the page (all of them together, one changed
//             page); one aimed at an audience (who: a segment of the visitors), or competing with another on the same part of the page,
//             is a variant tested against the page; one routed to a block for every page is a block fix. A side the person chose stays.
// runsOf      what "Do these" starts: one changed page for the page's side, one run of variants (one each), the block fixes. Each
//             request starts with the action's own words, as the person left them: what it makes is called by them.
const unquote = (x) => String(x ?? '').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim();
const lowerFirst = (x) => (x ? x[0].toLowerCase() + x.slice(1) : x);
export const blockSaid = (w) => (w?.block ? `${w.block === 'default-content' ? 'the text' : `the ${w.block} block`}${w.text ? ` (${unquote(clip(w.text, 60))})` : ''}` : 'the page');
export const SIDES = ['page', 'variant', 'block'];
function actionWords(o, fs) { const w = blockSaid(o.where); const cliff = fs.map(cliffOf).find(Boolean); const f = fs[0] || {}; const m = (fs.find((x) => x.measure) || {}).measure; const num = (name) => f.numbers?.find((n) => n.name === name)?.value;
  if (cliff) return { does: `Give visitors a reason to go on past ${w}, or bring up what matters below it.`, because: `${pct(cliff.saw)}% of views see it, ${cliff.most > cliff.below ? `between ${pct(cliff.below)}% and ${pct(cliff.most)}%` : `${pct(cliff.below)}%`} see anything below it.`, aim: 'go-on' };
  if (f.kind === 'audience' && o.who?.label) { const lw = share(num('leave without a click')); const sh = share(o.who.share ?? f.who?.share);
    return { does: `Shape the page around what ${lowerFirst(unquote(o.who.label))} come for.`, because: [sh != null ? `They are ${pct(sh)}% of visits` : '', lw != null ? `${pct(lw)}% of them leave without a click` : ''].filter(Boolean).join('; ').concat('.').replace(/^\.$/, ''), aim: 'audience' }; }
  if (m?.kind === 'nowhere') return { does: `Make ${unquote(m.target || w)} lead where visitors expect when they click it.`, because: unquote(f.says), aim: 'click', part: m.locate?.part || '' };
  if (m?.kind === 'clicks-to') return { does: `Make ${unquote(m.target || w)} easier to reach${m.device === 'mobile' ? ' and to tap on phones' : ''}.`, because: unquote(f.says), aim: 'click', part: m.locate?.part || '' };
  if (f.kind === 'friction' && f.where?.part) return { does: `Make the ${unquote(f.where.part)} in ${w} do what it seems to promise, or look like what it is.`, because: unquote(f.says), aim: 'click', part: f.where.part };
  return { does: unquote(o.says), because: '', aim: 'other' };
}
// What the page's findings rest on, by name: one row for each source they name, { kind, label, at, n, id? }. kind: one of the findings'
// source kinds; n: how many findings it gave; at: the day of its newest. Usage data is one row whatever read it (the data view, the
// friction, a reading of the page); the creator's own words one row; a file and a skill a row each, by their own name (id: which one)
const SOURCE_LABEL = { optel: 'Usage data', words: 'Your notes', audit: 'An audit', outcome: 'Measured outcomes' };
export function sourcesOf(findings = []) { const rows = new Map();
  for (const f of findings || []) { const s = f?.source; if (!s || !SOURCE_KINDS.includes(s.kind)) continue; const own = s.kind === 'skill' || s.kind === 'attachment'; const k = own ? `${s.kind}\u0000${s.id || s.label || ''}` : s.kind;
    const r = rows.get(k) || { kind: s.kind, label: clip(own ? s.label || s.id || (s.kind === 'skill' ? 'A skill' : 'A file') : SOURCE_LABEL[s.kind], 80), at: '', n: 0, ...(own && s.id ? { id: clip(s.id, 160) } : {}) };
    r.n += 1; const at = clip(s.at, 40); if (at > r.at) r.at = at; rows.set(k, r); }
  return [...rows.values()].sort((a, b) => SOURCE_KINDS.indexOf(a.kind) - SOURCE_KINDS.indexOf(b.kind) || a.label.localeCompare(b.label)).slice(0, 24); }
// issues: the page's open issues, each { id, title, fix, text, selector, block } (selector: its section; block: the block that section
// holds, when the read that found the issue says); route(text) → the output act or ask gives those words
export function actionsOf(findings = [], { pid = '', page = '/', outcomes = [], intents = [], issues = [], route = null, max = MAX_OPPORTUNITIES } = {}) {
  const byId = new Map((findings || []).filter(Boolean).map((f) => [f.id, f])); const own = (issues || []).filter((i) => i && i.fix && i.title).slice(0, 6);
  const ops = opportunitiesOf(findings, { pid, page, outcomes, intents, max })
    // (an issue kept from a reading of the page is said once: by its own action below, with the move it suggests)
    .filter((o) => !(own.length && o.findings.every((f) => byId.get(f.id)?.source?.id === 'fix-the-page')));
  const routed = (text) => { const out = typeof route === 'function' ? route(text) : null; return ['changed-page', 'variants', 'block'].includes(out) ? out : 'changed-page'; };
  const done = new Set((intents || []).filter((i) => i.status === 'chosen' || i.status === 'done').map((i) => i.id)); const declined = new Set((intents || []).filter((i) => i.status === 'declined').map((i) => i.id));
  const fromOps = ops.map((o) => { const fs = o.findings.map((f) => byId.get(f.id)).filter(Boolean); const w = actionWords(o, fs);
    // (an audience's action is for the whole page: the block its clicks go to most is part of its why, not where it applies)
    return { id: o.id, does: w.does, because: w.because, aim: w.aim, ...(w.part ? { part: w.part } : {}), where: w.aim === 'audience' ? { page: o.where.page } : o.where, ...(o.who ? { who: o.who } : {}), findings: o.findings, strength: o.strength, size: o.size, baseline: o.baseline, output: routed(w.does), ...(o.chosen ? { chosen: true } : {}) }; });
  const fromIssues = own.map((i) => { const id = intentId('issue', pid, i.id || i.title); const does = /[.!]$/.test(unquote(i.fix)) ? unquote(i.fix) : `${unquote(i.fix)}.`;
    return { id, does, because: unquote(`${i.title}${i.text ? `: ${i.text}` : ''}`), aim: 'issue', issue: true, where: { page, ...(typeof i.block === 'string' && /^[a-z][a-z0-9-]{0,60}$/.test(i.block) ? { block: i.block } : {}), ...(i.selector ? { selector: clip(i.selector, 300) } : {}) }, findings: [], strength: 'estimated', size: { visits: null, pages: 1 }, baseline: null, output: routed(does), ...(done.has(id) ? { chosen: true } : {}) }; }).filter((a) => !declined.has(a.id));
  // an action's sides: the page itself and a variant always; a block fix where it is about one of the page's blocks
  return [...fromOps, ...fromIssues].slice(0, max + 4).map((a) => ({ ...a, sides: a.where?.block && a.where.block !== 'default-content' && !a.who ? SIDES : SIDES.slice(0, 2), side: splitOf([a]).sides[a.id].side }));
}
// two changes for everyone compete when they are on the same block of the page (the same one: its place) and the same part of it (a change
// of the whole block competes with any change in it), or when both are about the whole page
// (an issue is pinned to its section, not to the block in it: where it names the block, it is that block's, whichever its selector)
const samePlace = (a, b) => { const x = a.where || {}; const y = b.where || {}; if (!x.block && !y.block) return (x.selector || '') === (y.selector || '') && !!(x.selector || a.aim === b.aim);
  return !!x.block && x.block === y.block && (a.issue || b.issue || (x.selector || '') === (y.selector || '')) && (!a.part || !b.part || a.part === b.part); };
export function splitOf(ticked = []) { const list = (ticked || []).filter((a) => a && a.id); const sides = {};
  for (const a of list) { if (SIDES.includes(a.forced)) sides[a.id] = { side: a.forced, why: 'chosen' };
    else if (a.output === 'block' && a.where?.block) sides[a.id] = { side: 'block', why: 'every page' };
    else if (a.who?.label || a.who === true) sides[a.id] = { side: 'variant', why: 'audience' };
    else if (a.output === 'variants') sides[a.id] = { side: 'variant', why: 'asked' }; }
  // (what is left is for everyone, into the page: unless it competes with another of them, or with one the person put into the page)
  const open = list.filter((a) => !sides[a.id]); const inPage = list.filter((a) => sides[a.id]?.side === 'page');
  for (const a of open) { const rivals = [...open, ...inPage].filter((b) => b.id !== a.id && samePlace(a, b)); sides[a.id] = rivals.length ? { side: 'variant', why: 'competes', with: rivals.map((b) => b.id) } : { side: 'page', why: 'everyone' }; }
  const of = (side) => list.filter((a) => sides[a.id].side === side);
  return { sides, page: of('page').map((a) => a.id), variants: of('variant').map((a) => a.id), blocks: of('block').map((a) => a.id), says: splitSays(list, sides) };
}
// the split, said before anything is made
export function splitSays(list, sides) { const of = (side) => list.filter((a) => sides[a.id]?.side === side); const p = of('page'), v = of('variant'), b = of('block'); const out = [];
  if (p.length) out.push(`${p.length === 1 ? 'This goes' : `These ${p.length} go`} into the page itself${p.length > 1 ? ', together, as one changed page' : ', as a changed page'}`);
  if (v.length) { const whos = [...new Set(v.map((a) => a.who?.label).filter(Boolean))]; out.push(`${v.length === 1 ? 'this is a variant' : `these ${v.length} are variants`}${whos.length ? ` for ${whos.map(lowerFirst).join(', and for ')}` : ''}, tested against the page`); }
  if (b.length) out.push(`${b.length === 1 ? 'this is' : `these ${b.length} are`} for ${[...new Set(b.map((a) => `the ${a.where.block} block`))].join(' and ')} on every page that uses it, made on its own board`);
  const s = out.join('; '); return s ? `${s[0].toUpperCase()}${s.slice(1)}.` : ''; }
// What "Do these" starts, from the ticked actions (each with its words as the person left them: says) and their split. A request is named
// by the action's own words
export function runsOf(ticked = [], split = splitOf(ticked)) { const by = new Map(ticked.map((a) => [a.id, a])); const words = (id) => unquote(by.get(id)?.says || by.get(id)?.does || ''); const rests = (ids) => [...new Set(ids.flatMap((id) => (by.get(id)?.findings || []).map((f) => f.id || f)))].slice(0, 24);
  const runs = [];
  if (split.page.length) { const ids = split.page; runs.push({ output: 'changed-page', ids, name: ids.length === 1 ? words(ids[0]) : clip(ids.map((id) => words(id).replace(/\.$/, '')).join('; '), 200), findings: rests(ids),
    text: ids.length === 1 ? words(ids[0]) : `${ids.map((id) => words(id).replace(/[.!]+$/, '')).join('; ')}.\n\nAll of these together, in one changed page:\n${ids.map((id, i) => `${i + 1}. ${words(id)}`).join('\n')}` }); }
  if (split.variants.length) { const ids = split.variants.slice(0, 6); const one = (id) => { const who = by.get(id)?.who?.label; return `${who ? `For ${lowerFirst(unquote(who))}: ` : ''}${words(id)}`; };
    // (one variant for an audience: the run is given who it is for, as the routing's own: never read from memory or the findings)
    const only = ids.length === 1 ? unquote(by.get(ids[0])?.who?.label || '') : '';
    runs.push({ output: 'variants', n: ids.length, ids, names: ids.map(words), findings: rests(ids), ...(only ? { audience: only } : {}),
      text: ids.length === 1 ? `Make a variant of this page, tested against it. ${one(ids[0])}` : `Make ${ids.length} variants of this page, one for each of these, each tested against the page:\n${ids.map((id, i) => `${i + 1}. ${one(id)}`).join('\n')}` }); }
  for (const id of split.blocks) { const a = by.get(id); runs.push({ output: 'block', ids: [id], block: a.where.block, name: words(id), findings: rests([id]), text: `${words(id)} For the ${a.where.block} block on every page that uses it.` }); }
  return runs; }

// ---------- at the site's reach (the new interface's signals on the site: NEXT.md, step 9) ----------
// Findings kept for a site as a whole (under siteFindingsId: an audit attached on the site, a file read there) become suggested actions
// too. What differs from a page's: an action goes where it is about, and nowhere else: the design system (a colour's contrast, a type
// size: nothing names one block or one page), one block on every page that uses it, or one page. There is no "for an audience" at this
// reach: a finding's group is not read, and a finding that is only about a group is left out. No side is offered to choose.
//   siteActionsOf  one action for each finding: what to do in plain words (the reading's own "fix" where it gave one), the finding as the
//                  why, where it applies ({ block? | page? , part? }), its side and the output that side makes
//   siteSplitOf    the ticked ones by side: { sides, system, blocks, pages, says }
//   siteRunsOf     what "Do these" starts: one request on the design system for all of the system's, one block fix for each block, one
//                  changed page for each page named
export const siteFindingsId = (site) => `site:${site}`;
export const SITE_SIDES = ['system', 'block', 'page'];
export const SITE_OUTPUT = { system: 'design-system', block: 'block', page: 'changed-page' };
export const MAX_SITE_ACTIONS = 12;
// what a card draws is plain text: control and direction characters to a space, a tag out whole
const plain = (x, n) => String(x ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2028\u2029\u2066-\u2069]/g, ' ').replace(/<[a-z!/?][^<>]{0,300}>/gi, ' ').replace(/<(?=[a-z!/?])/gi, '').replace(/\s+/g, ' ').trim().slice(0, n);
const stopped = (x) => (!x || /[.!?]$/.test(x) ? x : `${x}.`);
// (a page named by a finding is a path of the site, usage.mjs PAGE_PATH: a file's "//other.example/x" is not one, and the action is then the design system's)
const BLOCK_NAME = /^[a-z][a-z0-9-]{0,60}$/;
export function siteActionsOf(findings = [], { sid = '', intents = [], max = MAX_SITE_ACTIONS } = {}) {
  const done = new Set((intents || []).filter((i) => i.status === 'chosen' || i.status === 'done').map((i) => i.id)); const declined = new Set((intents || []).filter((i) => i.status === 'declined').map((i) => i.id));
  const seen = new Set(); const out = [];
  for (const f of [...(findings || [])].filter((x) => x && x.id && !CONTEXT.has(x.kind) && x.kind !== 'audience').sort((a, b) => (STRENGTH[b.strength] || 0) - (STRENGTH[a.strength] || 0))) {
    if (seen.has(f.id)) continue; seen.add(f.id); const id = intentId('site-action', sid, f.id); if (declined.has(id)) continue;
    const block = BLOCK_NAME.test(f.where?.block || '') && f.where.block !== 'default-content' ? f.where.block : ''; const page = !block && PAGE_PATH.test(f.where?.page || '') ? f.where.page : ''; const part = plain(f.where?.part, 120);
    const side = block ? 'block' : page ? 'page' : 'system'; const says = plain(f.says, 240); if (!says) continue; const fix = plain(f.fix, 200);
    out.push({ id, does: stopped(fix || `Put this right: ${says.replace(/[.!?]+$/, '')}`), because: stopped(says), aim: 'finding', where: { ...(block ? { block } : {}), ...(page ? { page } : {}), ...(part ? { part } : {}) },
      findings: [{ id: f.id, kind: f.kind, says, strength: f.strength }], strength: f.strength, source: { kind: f.source?.kind || '', label: plain(f.source?.label || f.source?.id, 80) },
      output: SITE_OUTPUT[side], side, sides: [side], ...(done.has(id) ? { chosen: true } : {}) }); if (out.length >= max) break; }
  return out;
}
export function siteSplitOf(ticked = []) { const list = (ticked || []).filter((a) => a && a.id && SITE_SIDES.includes(a.side)); const sides = Object.fromEntries(list.map((a) => [a.id, { side: a.side, why: a.side === 'system' ? 'the whole site' : a.side === 'block' ? 'every page' : 'one page' }]));
  const of = (side) => list.filter((a) => a.side === side); const s = of('system'), b = of('block'), p = of('page'); const said = [];
  if (s.length) said.push(`${s.length === 1 ? 'This goes' : `These ${s.length} go`} to the design system${s.length > 1 ? ', together, as one request' : ''}: the first change starts a draft, and no page changes until it is saved for the developers`);
  if (b.length) said.push(`${b.length === 1 ? 'this is' : `these ${b.length} are`} for ${[...new Set(b.map((a) => `the ${a.where.block} block`))].join(' and ')} on every page that uses it, made on its own board`);
  if (p.length) said.push(`${p.length === 1 ? 'this goes' : `these ${p.length} go`} into ${[...new Set(p.map((a) => a.where.page))].join(' and ')}, as a changed page`);
  const says = said.join('; '); return { sides, system: s.map((a) => a.id), blocks: b.map((a) => a.id), pages: p.map((a) => a.id), says: says ? `${says[0].toUpperCase()}${says.slice(1)}.` : '' }; }
export function siteRunsOf(ticked = [], split = siteSplitOf(ticked)) { const by = new Map(ticked.map((a) => [a.id, a])); const words = (id) => plain(unquote(by.get(id)?.says || by.get(id)?.does || ''), 600); const rests = (ids) => [...new Set(ids.flatMap((id) => (by.get(id)?.findings || []).map((f) => f.id || f)))].slice(0, 24);
  const together = (ids, tail) => (ids.length === 1 ? words(ids[0]) : `${ids.map((id) => words(id).replace(/[.!]+$/, '')).join('; ')}.\n\nAll of these together, ${tail}:\n${ids.map((id, i) => `${i + 1}. ${words(id)}`).join('\n')}`);
  const name = (ids) => (ids.length === 1 ? words(ids[0]) : clip(ids.map((id) => words(id).replace(/\.$/, '')).join('; '), 200)); const runs = [];
  if (split.system.length) { const ids = split.system.slice(0, 12); runs.push({ output: 'design-system', ids, name: name(ids), findings: rests(ids), text: together(ids, 'in the design system') }); }
  for (const block of [...new Set(split.blocks.map((id) => by.get(id).where.block))]) { const ids = split.blocks.filter((id) => by.get(id).where.block === block);
    runs.push({ output: 'block', ids, block, name: name(ids), findings: rests(ids), text: `${together(ids, `for the ${block} block`)}${ids.length === 1 ? ` For the ${block} block on every page that uses it.` : `\n\nFor the ${block} block on every page that uses it.`}` }); }
  for (const page of [...new Set(split.pages.map((id) => by.get(id).where.page))]) { const ids = split.pages.filter((id) => by.get(id).where.page === page);
    runs.push({ output: 'changed-page', ids, page, name: name(ids), findings: rests(ids), text: together(ids, 'in one changed page') }); }
  return runs; }

// ---------- at a block's reach (the new interface's signals on a block's board: NEXT.md, step 7) ----------
// The findings kept for a block across the site (block-evidence.mjs: its friction on the pages that use it, kept under
// block:<site>:<block>) become suggested actions too. Each is a fix of that block on every page that uses it: no other side, no
// audience. A finding kept with the block that is about another part of its pages (nearby) is left out: it is for a run to weigh.
//   blockActionsOf  one action for each of the block's own findings: what to do in plain words, the finding as the why
//   blockSplitOf    the ticked ones: all of them the block's, said in a sentence
//   blockRunsOf     what "Do these" starts: one request on the block's board, for all of them together
export const MAX_BLOCK_ACTIONS = 12;
export function blockActionsOf(findings = [], { bid = '', block = '', intents = [], max = MAX_BLOCK_ACTIONS } = {}) {
  if (!BLOCK_NAME.test(block || '')) return [];
  const done = new Set((intents || []).filter((i) => i.status === 'chosen' || i.status === 'done').map((i) => i.id));
  const declined = new Set((intents || []).filter((i) => i.status === 'declined').map((i) => i.id));
  const own = [...(findings || [])].filter((f) => f && f.id && !CONTEXT.has(f.kind) && f.where?.block === block);
  own.sort((a, b) => (STRENGTH[b.strength] || 0) - (STRENGTH[a.strength] || 0));
  const seen = new Set();
  const out = [];
  for (const f of own) {
    if (seen.has(f.id)) continue;
    seen.add(f.id);
    const id = intentId('block-action', bid, f.id);
    if (declined.has(id)) continue;
    const says = plain(f.says, 240);
    if (!says) continue;
    const part = plain(f.where?.part, 120);
    const text = plain(f.where?.text, 120);
    const w = actionWords({ where: { block, ...(text ? { text } : {}) }, says }, [f]);
    out.push({ id, does: stopped(plain(w.does, 300)), because: stopped(plain(w.because, 300) || says), aim: w.aim, where: { block, ...(text ? { text } : {}), ...(part ? { part } : {}) },
      findings: [{ id: f.id, kind: f.kind, says, strength: f.strength }], strength: f.strength, output: 'block', side: 'block', sides: ['block'], ...(done.has(id) ? { chosen: true } : {}) });
    if (out.length >= max) break;
  }
  return out;
}
export function blockSplitOf(ticked = [], block = '') {
  const list = (ticked || []).filter((a) => a && a.id);
  const sides = Object.fromEntries(list.map((a) => [a.id, { side: 'block', why: 'every page' }]));
  const says = !list.length ? '' : list.length === 1 ? `This changes the ${block} block on every page that uses it.` : `These ${list.length} change the ${block} block on every page that uses it, together, as one request.`;
  return { sides, page: [], variants: [], blocks: list.map((a) => a.id), says };
}
export function blockRunsOf(ticked = [], block = '') {
  const list = (ticked || []).filter((a) => a && a.id).slice(0, 12);
  if (!list.length) return [];
  const words = (a) => plain(unquote(a.says || a.does || ''), 600);
  const ids = list.map((a) => a.id);
  const all = list.length === 1 ? words(list[0]) : `${list.map((a) => words(a).replace(/[.!]+$/, '')).join('; ')}.\n\nAll of these together, for the ${block} block:\n${list.map((a, i) => `${i + 1}. ${words(a)}`).join('\n')}`;
  const name = list.length === 1 ? words(list[0]) : clip(list.map((a) => words(a).replace(/\.$/, '')).join('; '), 200);
  const findings = [...new Set(list.flatMap((a) => (a.findings || []).map((f) => f.id || f)))].slice(0, 24);
  return [{ output: 'block', block, ids, name, findings, text: `${all}${list.length === 1 ? ' ' : '\n\n'}For the ${block} block on every page that uses it.` }];
}


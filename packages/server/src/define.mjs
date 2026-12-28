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
import { intentId, STOP } from './findings.mjs';
import { rankByOutcomes, probeLabel } from './measures.mjs';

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
//             is a variant to compare with the page; one routed to a block for every page is a block fix. A side the person chose stays.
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
// A block's own findings (its evidence across the site) as suggested actions: one a finding, each a fix of the block on every page that uses
// it (its one side). Findings of other blocks near it on those pages are not its own
export function blockActionsOf(findings = [], { pid = '', page = '/', block, max = MAX_OPPORTUNITIES } = {}) {
  return (findings || []).filter((f) => f?.id && f.where?.block === block && f.kind !== 'outcome').sort((a, b) => (STRENGTH[b.strength] || 0) - (STRENGTH[a.strength] || 0))
    .flatMap((f) => actionsOf([f], { pid: `${pid}:${f.id}`, page }).slice(0, 1)).slice(0, max).map((a) => ({ ...a, output: 'block', sides: ['block'], side: 'block' })); }
// the one run of a block's ticked actions: one request on its board, in the actions' own words
export function blockRunOf(ticked = [], block) { const words = ticked.map((a) => unquote(a.says || a.does)); const one = words.length === 1; const all = words.map((w) => w.replace(/[.!]+$/, '')).join('; ');
  return { output: 'block', block, ids: ticked.map((a) => a.id), name: one ? words[0] : clip(all, 200), findings: [...new Set(ticked.flatMap((a) => (a.findings || []).map((f) => f.id)))].slice(0, 24),
    text: one ? `${words[0]} For the ${block} block on every page that uses it.` : `${all}. For the ${block} block on every page that uses it.\n\nAll of these together, in the one block:\n${words.map((w, i) => `${i + 1}. ${w}`).join('\n')}` }; }
// where findings come from, as people name it: one row a source, how many findings it gave and when the newest was read. All of a page's
// usage data is one source, whichever read gave it; a file and a skill are each their own
const SOURCE_SAID = { optel: 'Usage data', words: 'Your notes', outcome: 'Earlier changes, measured' };
export function sourcesOf(findings = []) { const m = new Map();
  for (const f of findings || []) { const s = f?.source; if (!s?.kind) continue; const said = SOURCE_SAID[s.kind]; const name = clip(s.label || String(s.id || '').replace(/@.*$/, ''), 80); const k = said ? s.kind : `${s.kind}\u0000${name}`;
    const label = said || (s.kind === 'skill' ? `${name ? name[0].toUpperCase() + name.slice(1) : 'Evidence'}, a skill` : s.kind === 'attachment' ? clip(s.id, 80) || 'A file' : name || 'An audit');
    const r = m.get(k) || { kind: s.kind, label, at: '', n: 0 }; r.n += 1; if (String(s.at || '') > r.at) r.at = String(s.at); m.set(k, r); }
  return [...m.values()]; }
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
  if (v.length) { const whos = [...new Set(v.map((a) => a.who?.label).filter(Boolean))]; out.push(`${v.length === 1 ? 'this is a variant' : `these ${v.length} are variants`}${whos.length ? ` for ${whos.map(lowerFirst).join(', and for ')}` : ''}, to compare with the page`); }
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
      text: ids.length === 1 ? `Make a variant of this page, to compare with it. ${one(ids[0])}` : `Make ${ids.length} variants of this page, one for each of these, each to compare with the page:\n${ids.map((id, i) => `${i + 1}. ${one(id)}`).join('\n')}` }); }
  for (const id of split.blocks) { const a = by.get(id); runs.push({ output: 'block', ids: [id], block: a.where.block, name: words(id), findings: rests([id]), text: `${words(id)} For the ${a.where.block} block on every page that uses it.` }); }
  return runs; }

// ---------- a whole site's suggested actions (its board): one a finding ----------
// Each finding kept for the site (a file, an audit) as an action: what its source says to do, else to put right what it says. Where it is made: a
// block of the site, on every page that uses it (block); a page, by going into it (changed-page); else the design system (design-system: its
// side, system). A block's or a page's may be made in the system instead, if the person says so. Nobody in particular: an audience has no side here.
//   siteActionsOf(findings, { pid, blocks, pages, intents })   blocks: the names the site uses; pages: (path) → whether it is a page of the site
//   siteSplitOf(ticked)                                        { sides, system, blocks, pages, says }
//   siteRunsOf(ticked, split)                                  one request on the design system, one a block, one a page, in the actions' own words
export function siteActionsOf(findings = [], { pid = '', blocks = [], pages = () => false, intents = [], max = MAX_OPPORTUNITIES } = {}) { const known = new Set(blocks); const by = (st) => new Set((intents || []).filter((i) => st.includes(i.status)).map((i) => i.id)); const declined = by(['declined']), done = by(['chosen', 'done']);
  return (findings || []).filter((f) => f?.id && f.says && !CONTEXT.has(f.kind) && f.kind !== 'audience').sort((a, b) => (STRENGTH[b.strength] || 0) - (STRENGTH[a.strength] || 0)).map((f) => { const id = intentId('opportunity', pid, f.id); const block = known.has(f.where?.block) ? f.where.block : ''; const page = !block && f.where?.page ? f.where.page : '';
    const says = unquote(clip(f.fix || `Put right: ${f.says}`, 300)); const output = block ? 'block' : page ? 'changed-page' : 'design-system';
    return { id, does: /[.!?]$/.test(says) ? says : `${says}.`, because: unquote(clip(f.says, 300)), aim: 'site', where: { ...(block ? { block } : {}), ...(page ? { page, known: !!pages(page) } : {}), ...(f.where?.part ? { part: clip(f.where.part, 120) } : {}) }, findings: [{ id: f.id, kind: f.kind, says: clip(f.says, 240), strength: f.strength }], strength: f.strength, baseline: null, output,
      sides: block ? ['block', 'system'] : page ? ['page', 'system'] : ['system'], side: block ? 'block' : page ? 'page' : 'system', ...(done.has(id) ? { chosen: true } : {}) }; }).filter((a) => !declined.has(a.id)).slice(0, max + 4); }
export function siteSplitOf(ticked = []) { const list = (ticked || []).filter((a) => a?.id); const sides = Object.fromEntries(list.map((a) => [a.id, a.sides.includes(a.forced) ? { side: a.forced, why: 'chosen' } : { side: a.side, why: { block: 'every page', page: 'one page', system: 'the whole site' }[a.side] }]));
  const of = (side) => list.filter((a) => sides[a.id].side === side); const sys = of('system'), bs = of('block'), ps = of('page'); const names = (xs) => [...new Set(xs)].join(' and '); const out = [];
  if (sys.length) out.push(`${sys.length === 1 ? 'this goes' : `these ${sys.length} go`} into the design system${sys.length > 1 ? ', together, as one request' : ''}`);
  if (bs.length) out.push(`${bs.length === 1 ? 'this is' : `these ${bs.length} are`} for ${names(bs.map((a) => `the ${a.where.block} block`))} on every page that uses it, made on its own board`);
  if (ps.length) out.push(`${ps.length === 1 ? 'this is' : `these ${ps.length} are`} for ${names(ps.map((a) => a.where.page))}, made on that page`);
  const says = out.join('; '); return { sides, system: sys.map((a) => a.id), blocks: bs.map((a) => a.id), pages: ps.map((a) => a.id), says: says ? `${says[0].toUpperCase()}${says.slice(1)}.` : '' }; }
export function siteRunsOf(ticked = [], split = siteSplitOf(ticked)) { const by = new Map(ticked.map((a) => [a.id, a])); const words = (a) => unquote(a.says || a.does); const runs = [];
  // (one request for several actions: named by all of them, then each on its line)
  const together = (list, tail) => { const ws = list.map(words); const all = ws.map((w) => w.replace(/[.!]+$/, '')).join('; '); return { ids: list.map((a) => a.id), name: ws.length === 1 ? ws[0] : clip(all, 200), findings: [...new Set(list.flatMap((a) => a.findings.map((f) => f.id)))].slice(0, 24), text: ws.length === 1 ? ws[0] : `${all}.\n\nAll of these together, ${tail}:\n${ws.map((w, i) => `${i + 1}. ${w}`).join('\n')}` }; };
  const grouped = (ids, key) => { const m = new Map(); for (const id of ids) { const a = by.get(id); m.set(a.where[key], [...(m.get(a.where[key]) || []), a]); } return [...m]; };
  if (split.system.length) runs.push({ output: 'design-system', ...together(split.system.map((id) => by.get(id)), 'in the design system') });
  for (const [block, list] of grouped(split.blocks, 'block')) runs.push(blockRunOf(list, block));
  for (const [path, list] of grouped(split.pages, 'page')) runs.push({ output: 'changed-page', path, ...together(list, 'in one changed page') });
  return runs; }

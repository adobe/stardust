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

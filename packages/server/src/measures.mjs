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
// Measures (docs/MEASURES.md): each intent with a goal leaves a probe on the version that answers it (a variant, a
// draft, a saved change), its baseline (now) from the findings; the same probe is read on any version once it has traffic, and what it
// reads comes back as an outcome, a finding (kind outcome) about the intent, the version and the change, which ranks what is proposed next.
// Serving versions and reading A/B results is not Stardust's: an outcome is a version's own traffic against the baseline it started from.
//   probe     { id: 'pr_…', kind, locate, target, to, device, below, now, sampled, aim, intent, finding, version: { kind, id, url, since, change,
//             pages }, label, at }: a block's version reads the pages that use it (pages)
//   kinds     reach      the share of views that see the block (viewblock), as the data view counts it
//             fold, keep read from traffic as reach (fold: it should sit on the first screen; keep: a part that works, kept): the layout half of
//                        fold is checked on the drawn page, as Fix the page's probes are (issues.mjs)
//             after      the share of views that reach the block it clears the way to (below)
//             clicks-to  the share of a block's clicks that reach its target: a link or button that works (a part of it, by its selector; a
//                        destination, by its path), on one device when it says so
//             nowhere    the share of a block's clicks that go nowhere (at a part of it, by its selector)
// A block's probe is summed over the pages that use it: each page's counts added, then the share taken once. Plain JavaScript: run on
// bundles in the creator's browser (the extension's background, the key held there) and on the server when there is no extension.
import * as O from './vendor/optel-client.js';
import { blockOf, goesNowhere, MIN_SAMPLED } from './friction.mjs';
import { blockOfSource } from './signals.mjs';
import { findingOf, findingId, MEASURES, STRENGTHS } from './findings.mjs';
import { samePath } from './optel-pack.mjs';
import { topDivs } from './newpage.mjs';
import { blocksOfSection } from './variant.mjs';

export const PROBES = MEASURES;
export { MIN_SAMPLED };
// which way a probe should move for its intent to be met, unless the goal says
const AIM = { nowhere: 'down' };
// a change under two points is no change (shares of sampled views)
const SAME = 0.02;
const pct = (x) => Math.round(x * 100);
const clip = (s, n) => String(s ?? '').slice(0, n);
const share = (v) => (v != null && Number.isFinite(+v) && +v >= 0 && +v <= 1 ? +v : null);
const BLOCK = /^[a-z][a-z0-9-]{0,60}$/;
const probeId = (...p) => findingId('probe', ...p).replace(/^f_/, 'pr_');
const day = (t) => clip(t, 10);

// ---------- a probe ----------
// what a probe counts, in words: "the cards block's clicks that go nowhere"
export function probeLabel(p) {
  const b = p.locate?.block || blockOf(p.locate?.selector) || 'page'; const on = p.device === 'mobile' ? ' on phones' : p.device === 'desktop' ? ' on desktops' : '';
  const at = p.locate?.part && p.locate.part !== 'the block itself' ? ` (its ${p.locate.part})` : '';
  if (p.kind === 'clicks-to') return `the ${b} block's clicks${on} that reach ${p.target || (p.to ? p.to : 'a link or button')}`;
  if (p.kind === 'nowhere') return `the ${b} block's clicks${on} that go nowhere${at}`;
  if (p.kind === 'after') return `views${on} that reach the ${p.below?.block || b} block`;
  if (p.kind === 'fold') return `views${on} that see the ${b} block (on the first screen)`;
  return `views${on} that see the ${b} block`;
}
// the finding whose measure is this one (same kind, same place): its value today and its sample
const sameMeasure = (a, b) => a && b && a.kind === b.kind && (a.locate?.block || '') === (b.locate?.block || '') && (a.locate?.selector || '') === (b.locate?.selector || '')
  && (a.device || '') === (b.device || '') && (a.to || '') === (b.to || '');
export function baselineOf(measure, findings = []) {
  const f = (findings || []).find((x) => sameMeasure(x?.measure, measure)); if (!f) return null;
  return { id: f.id, now: share(f.measure.now), sampled: f.measure.sampled ?? f.numbers?.find((n) => n.sampled != null)?.sampled ?? null };
}

// a goal for an intent: its own when it has one; else (an intent stated in words, until the agent states goals) the measure of the finding it
// rests on that bears on the version: about a block the version changed, or one the request names ("the discover more cards"); one with
// a number today first, friction first, then the strongest and largest, outcomes of earlier changes weighing in (rankByOutcomes). None bears on it: no goal, no probe.
export function goalOf(intent, findings = [], { blocks = [], words = '', outcomes = [] } = {}) {
  if (intent?.goal?.measure && PROBES.includes(intent.goal.measure.kind)) return intent.goal;
  const rests = new Set(intent?.rests || []); const said = ` ${String(words || intent?.says || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  const named = (b) => b && said.includes(` ${b.replace(/-/g, ' ')} `);
  const touched = new Set(blocks || []);
  const cands = (findings || []).filter((f) => f?.measure && PROBES.includes(f.measure.kind) && (!rests.size || rests.has(f.id)))
    .filter((f) => { const b = f.measure.locate?.block || f.where?.block; return touched.has(b) || named(b); });
  if (!cands.length) return null;
  const [best] = rankByOutcomes(cands, outcomes, { first: (f) => (f.measure.now != null ? 2 : 0) + (f.kind === 'friction' ? 1 : 0) });
  return { measure: best.measure, now: share(best.measure.now) ?? undefined, aim: AIM[best.measure.kind] || 'up', from: best.id };
}

// the probe a goal leaves on a version: its id from the intent, the version and what it counts (the same read again, the same probe)
export function probeOf(goal, { intent = null, version = {}, findings = [], at = '' } = {}) {
  const m = goal?.measure; if (!m || !PROBES.includes(m.kind)) return null;
  const locate = Object.fromEntries(Object.entries(m.locate || {}).filter(([k, v]) => ['block', 'part', 'selector', 'text', 'href', 'page'].includes(k) && typeof v === 'string' && v).map(([k, v]) => [k, clip(v, 300)]));
  if (locate.block && !BLOCK.test(locate.block)) return null;
  const base = baselineOf(m, findings) || (goal.from ? (() => { const f = findings.find((x) => x.id === goal.from); return f?.measure ? { id: f.id, now: share(f.measure.now), sampled: f.measure.sampled ?? null } : null; })() : null);
  const v = { kind: clip(version.kind || 'version', 20), id: clip(version.id || '', 300), ...(version.url ? { url: clip(version.url, 600) } : {}), ...(version.since ? { since: clip(version.since, 40) } : {}), ...(version.change ? { change: clip(version.change, 300) } : {}),
    ...(Array.isArray(version.pages) && version.pages.length ? { pages: version.pages.filter((x) => typeof x === 'string' && /^\/[^\s?#]{0,300}$/.test(x)).slice(0, 30) } : {}) };
  const p = { kind: m.kind, locate, ...(m.target ? { target: clip(m.target, 200) } : {}), ...(m.to ? { to: clip(m.to, 300) } : {}), ...(['mobile', 'desktop'].includes(m.device) ? { device: m.device } : {}),
    ...(m.below?.block ? { below: { block: clip(m.below.block, 60) } } : {}) };
  const now = share(goal.now) ?? base?.now ?? null;
  return { id: probeId(intent?.id || '', v.kind, v.id, p.kind, JSON.stringify(p.locate), p.to || '', p.device || '', p.below?.block || ''), ...p, now, sampled: base?.sampled ?? null,
    aim: ['up', 'down'].includes(goal.aim) ? goal.aim : AIM[m.kind] || 'up', ...(intent?.id ? { intent: intent.id } : {}), ...(base?.id ? { finding: base.id } : {}), version: v, label: probeLabel(p), at: clip(at, 40) };
}

// a probe as kept, checked again (one from the browser or the store): its kind, place and numbers; else null
export function probeChecked(x) {
  if (!x || typeof x !== 'object' || !/^pr_[a-z0-9]{4,40}$/.test(x.id || '') || !PROBES.includes(x.kind)) return null;
  const p = probeOf({ measure: x, now: x.now, aim: x.aim }, { intent: /^i_/.test(x.intent || '') ? { id: x.intent } : null, version: x.version || {}, at: x.at });
  return p ? { ...p, id: x.id, sampled: Number.isFinite(+x.sampled) && x.sampled != null ? +x.sampled : null, ...(/^f_/.test(x.finding || '') ? { finding: x.finding } : {}) } : null;
}

// the blocks a variant changed: those in its changed sections, its looks' and the blocks made for it
export function changedBlocks(v) {
  const out = new Set([...(v?.looks || []).map((l) => l?.block), ...(v?.blocks || [])].filter((b) => typeof b === 'string' && BLOCK.test(b)));
  const main = /<main>([\s\S]*)<\/main>/i.exec(String(v?.html || ''))?.[1]; const changed = Array.isArray(v?.changed) ? v.changed : null;
  if (main) topDivs(main).forEach((sec, i) => { if (changed && !changed[i]) return; const inner = sec.replace(/^<div\b[^>]*>/i, '').replace(/<\/div>$/i, '');
    for (const cls of blocksOfSection(inner)) { const b = cls.split(/\s+/)[0]; if (BLOCK.test(b) && !/^(section-metadata|metadata)$/.test(b)) out.add(b); } });
  return [...out];
}

// the probes a version leaves: one per intent with a goal (its own, or one its findings give that bears on the version)
export function probesFor({ intents = [], findings = [], version = {}, blocks = [], words = '', outcomes = [], at = '' } = {}) {
  const out = []; for (const i of intents || []) { const g = goalOf(i, findings, { blocks, words, outcomes }); const p = g && probeOf(g, { intent: i, version, findings, at }); if (p && !out.some((x) => x.id === p.id)) out.push(p); }
  return out;
}

// ---------- read on traffic ----------
const blockOfProbe = (p) => (p.kind === 'after' ? p.below?.block : p.locate?.block || blockOf(p.locate?.selector)) || null;
const pathTo = (t) => { try { return samePath(new URL(t).pathname); } catch { return String(t || '').startsWith('/') ? samePath(String(t).split(/[?#]/)[0]) : ''; } };
const seeing = (k) => ['reach', 'fold', 'keep', 'after'].includes(k);
// a probe counted on one page's bundles: hits of how many (Optel's weights), on how many sampled views; { why } when traffic cannot say
// (a probe that finds its place by words or a link, not a block: checked on the drawn page instead)
export function countProbe(bundles, probe, { since = null, until = null } = {}) {
  const block = blockOfProbe(probe || {}); if (!block) return { hits: 0, of: 0, sampled: 0, views: 0, why: 'it finds its place by words or a link, which visits do not record: it is checked on the drawn page' };
  let views = O.realViews(bundles || []); if (probe.device) views = views.filter((b) => O.device(b) === probe.device);
  if (since || until) views = views.filter((b) => { const t = String(b.time || b.timeSlot || ''); return (!since || t >= since) && (!until || t < until); });
  let hits = 0, of = 0, sampled = 0;
  for (const b of views) { const w = b.weight || 1;
    if (seeing(probe.kind)) { of += w; sampled += 1; if (O.events(b, 'viewblock').some((e) => blockOfSource(e.source) === block) || O.events(b, 'click').some((e) => blockOf(e.source) === block)) hits += w; continue; }
    const pageUrl = b.url || ''; let any = false;
    for (const e of O.events(b, 'click')) { const src = String(e.source || '').trim(); if (blockOf(src) !== block || O.classifyConsent(src)) continue; any = true; of += w;
      const dead = goesNowhere(e, pageUrl); const at = !probe.locate?.selector || src === probe.locate.selector;
      if (probe.kind === 'nowhere' ? dead && at : !dead && at && (!probe.to || pathTo(e.target) === samePath(probe.to))) hits += w; }
    if (any) sampled += 1; }
  return { hits: Math.round(hits), of: Math.round(of), sampled, views: views.length };
}
export const valueOf = (c) => (c?.of ? +(c.hits / c.of).toFixed(4) : null);
// counts added up (a block's probe over the pages that use it): the share taken once, over all of them
export function sumCounts(list) {
  const c = { hits: 0, of: 0, sampled: 0, views: 0 }; for (const x of list || []) for (const k of Object.keys(c)) c[k] += Number(x?.[k]) || 0;
  return c;
}
// a probe read on bundles of one page or of several (paths: the pages that use its block, each counted on its own views), summed
export function readProbe(bundles, probe, { paths = null, since = null, until = null } = {}) {
  if (!paths?.length) { const c = countProbe(bundles, probe, { since, until }); return { ...c, value: valueOf(c) }; }
  const by = new Map(paths.map((p) => [samePath(p), []])); for (const b of bundles || []) by.get(samePath(O.pathOf(b)))?.push(b);
  const pages = [...by].map(([path, bs]) => ({ path, ...countProbe(bs, probe, { since, until }) })); const c = sumCounts(pages); if (pages.some((x) => x.why) && !c.of) c.why = pages.find((x) => x.why).why;
  return { ...c, value: valueOf(c), pages: pages.filter((x) => x.of).map((x) => ({ path: x.path, value: valueOf(x), sampled: x.sampled })) };
}
// a read the browser sent, checked: whole counts, hits within what they count
export function countChecked(c) {
  const n = (v) => (v != null && Number.isFinite(+v) && +v >= 0 && +v < 1e12 ? Math.round(+v) : null);
  const out = { hits: n(c?.hits), of: n(c?.of), sampled: n(c?.sampled), views: n(c?.views) ?? 0 }; if (out.hits == null || out.of == null || out.sampled == null || out.hits > out.of) return null;
  return out;
}

// ---------- the outcome ----------
// what a read says against the probe's baseline: better, worse, the same, too few views to say, or the first read (today's number, no
// baseline yet); sure when the difference holds on the samples (two proportions, p < 0.05)
export function outcomeOf(probe, count, { min = MIN_SAMPLED } = {}) {
  const after = valueOf(count); const sampled = count?.sampled || 0;
  if (count?.why) return { verdict: 'unread', why: count.why, after: null, sampled: 0 };
  if (after == null || sampled < min) return { verdict: 'too-few', after, sampled };
  const before = share(probe.now); if (before == null) return { verdict: 'baseline', after, sampled };
  const d = after - before; const good = probe.aim === 'down' ? -d : d; const n0 = probe.sampled || 0;
  const sure = n0 > 0 ? O.compareProportions(Math.round(before * n0), n0, Math.round(after * sampled), sampled).significant : false;
  return { verdict: Math.abs(d) < SAME ? 'same' : good > 0 ? 'better' : 'worse', before, after, delta: +d.toFixed(4), sampled, sure };
}
const VERDICT = { better: 'better', worse: 'worse', same: 'about the same' };
// the outcome as a finding (kind outcome, source outcome): what the version's traffic did, linked to the intent, the version and the change
export function outcomeFinding(probe, outcome, { at = '', since = '', days = null, site = '', page = '' } = {}) {
  if (!probe || !['better', 'worse', 'same', 'baseline'].includes(outcome?.verdict)) return null;
  const what = probe.label || probeLabel(probe); const from = since ? `Since ${day(since)}` : 'On its traffic';
  const says = outcome.verdict === 'baseline' ? `${from}, ${pct(outcome.after)}% of ${what} (${outcome.sampled} sampled views); no number from before to compare with.`
    : `${from}, ${pct(outcome.after)}% of ${what}, from ${pct(outcome.before)}% before (${outcome.sampled} sampled views): ${VERDICT[outcome.verdict]}${outcome.verdict === 'same' ? '' : outcome.sure ? ', a difference that holds' : ', too small a sample to be sure'}.`;
  const block = blockOfProbe(probe); const of = probe.kind === 'clicks-to' || probe.kind === 'nowhere' ? `the ${block} block's clicks` : 'views';
  return findingOf({ id: findingId('outcome', probe.id), source: { kind: 'outcome', id: probe.id, at: day(at), ...(since ? { start: day(since) } : {}), ...(days ? { days } : {}) }, kind: 'outcome', strength: 'measured', says,
    where: { ...(site ? { site } : {}), ...(page ? { page } : {}), ...(block ? { block } : {}), ...(probe.locate?.part ? { part: probe.locate.part } : {}), ...(probe.locate?.selector ? { selector: probe.locate.selector } : {}) },
    ...(probe.device ? { who: { label: probe.device === 'mobile' ? 'Visitors on phones' : 'Visitors on desktops', device: probe.device } } : {}),
    numbers: [{ name: what, value: outcome.after, of, sampled: outcome.sampled }, ...(outcome.before != null ? [{ name: 'before', value: outcome.before, of, sampled: probe.sampled ?? undefined }] : [])],
    measure: { ...probe, now: outcome.after, sampled: outcome.sampled },
    about: { intent: probe.intent, version: probe.version?.url || probe.version?.id, change: probe.version?.change, probe: probe.id, verdict: outcome.verdict } });
}

// a probe for a card: what it counts, its number today, the last outcome read
export const probeCard = (p, outcome = null) => ({ id: p.id, label: p.label || probeLabel(p), kind: p.kind, now: p.now, aim: p.aim, ...(outcome ? { outcome: { verdict: outcome.verdict, after: outcome.after ?? null, sampled: outcome.sampled ?? 0, at: outcome.at || '', since: outcome.since || '' } } : {}) });

// ---------- outcomes rank what comes next ----------
// opportunities (findings with a measure, or intents with a goal) ranked by size times strength (DESIGNER.md, decided 14), an earlier
// change's outcome on the same kind of measure on the same block weighing in: one that worked raises it, one that did not lowers it
const STRENGTH = { measured: 1, estimated: 0.8, reported: 0.6, assumed: 0.4 };
const measureOfItem = (x) => x?.goal?.measure || x?.measure || null;
export function outcomeWeight(item, outcomes = []) {
  const m = measureOfItem(item); if (!m) return 1; const b = m.locate?.block || item.where?.block; let w = 1;
  for (const o of outcomes || []) { const om = o?.measure; if (o?.kind !== 'outcome' || !om || om.kind !== m.kind || (om.locate?.block || o.where?.block) !== b) continue;
    w *= { better: 1.25, worse: 0.8, same: 0.9 }[o.about?.verdict] || 1; }
  return w;
}
export function rankByOutcomes(list, outcomes = [], { first = () => 0 } = {}) {
  const size = (x) => x?.who?.share ?? share(measureOfItem(x)?.now) ?? 0.5; const score = (x) => (STRENGTH[x?.strength] ?? (STRENGTHS.includes(x?.strength) ? 0.5 : 0.7)) * Math.max(size(x), 0.05) * outcomeWeight(x, outcomes);
  return [...(list || [])].map((x, i) => ({ x, i })).sort((a, b) => first(b.x) - first(a.x) || score(b.x) - score(a.x) || a.i - b.i).map(({ x }) => x);
}

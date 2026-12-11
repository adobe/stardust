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
// From the page's reading (regions, tensions, abstentions, reach) to comments pinned on the page.
// Every text is one short piece; the evidence stays behind "why". Nothing here writes the page.
import { pct, clause, firstSentence, words } from './text.mjs';

const pred = (r, audience, device) => r.predicted?.[audience]?.[device] || null;
// The comment leads with the ask: the first sentence that starts with an imperative verb, else the first sentence.
const IMP = /^(Expose|Swap|Bring|Redesign|Make|Ask|Consider|Keep|Move|Show|Put|Add|Give|Place|Anchor|Pull|Drop|Open|Shorten|Try|Let|Lead|Start|Replace|Split|Stack|Hide|Merge|Turn)\b/;
const ask = (t) => { const ss = String(t || '').trim().split(/(?<=[.!?])\s+(?=[A-Z"(])/); const hit = ss.find((x) => IMP.test(x)); return clause(hit || ss[0]); };
const sev = (t) => (t.severity === 'high' ? 10 : t.severity === 'medium' ? 7 : t.severity === 'low' ? 4 : 3);

// On an EDS draft the regions live in blocks: the design's catalogue says which block holds which content slot (s2 → s02 → explore-cards).
function draftLocator(r, catalogue) { if (!catalogue?.blocks) return null; const pad = r.id === 's0' ? 's01' : String(r.id).replace(/^s(\d)(?!\d)/, 's0$1'); const b = catalogue.blocks.find((x) => (x.slots || []).some((sl) => String(sl).split(' ')[0] === pad)); return { cls: b ? b.name : null, heading: (r.name || '').trim() }; }
export function buildComments({ reading, regions, candidates, page, front, catalogue }, { audience, device }) {
  const A = reading.audiences?.[audience] || {}; const out = [];
  const liveDepth = front?.slots?.audiences?.[audience]?.[device] ? { grain: front.slots.audiences[audience][device].grain || 0.25, depth: front.slots.audiences[audience][device].depth, vh: 900, confidence: front.slots.audiences[audience][device].confidence || 'low', label: front.slots.audiences[audience].label || audience } : null;
  // on a live page our selectors (from the captured/reskinned page) do not exist; locate blocks by their class and heading instead
  const live = !!page?.live; const locOf = (r) => (live ? { cls: /^[a-z-]+$/.test(r.oldBlock || '') && !/fragment/.test(r.oldBlock) ? r.oldBlock : null, heading: (r.name || '').trim() } : null);
  const selOf = (rid) => regions.find((x) => x.id === rid)?.selector || null;
  const draft = !!page?.draft && !!catalogue; const attach = (c, r) => { if (live) { c.selector = null; c.locator = locOf(r); } else if (draft) { c.selector = null; c.locator = draftLocator(r, catalogue); } return c; };
  for (const r of reading.regions) {
    if (r.id === 'nav' || r.id === 'footer') continue; const p = pred(r, audience, device); const sel = selOf(r.id);
    for (const t of r.tensions || []) {
      if (t.device && t.device !== device) continue;
      const target = t.target?.selector || sel || (live || draft ? 'located' : null); if (!target) continue;
      if (t.kind === 'abstain') out.push({ id: `t:${t.id}`, kind: 'measure', regionId: r.id, tensionId: t.id, selector: target, weight: sev(t) + 2, text: words(`The site has never run this. Protect it and measure it.`), why: words(`${firstSentence(r.novel || r.abstainStatement)} Measure: ${t.measurement?.what}.`, 40), lessonIds: t.lessonIds || [] });
      else if (/^None\b/.test(t.suggestion)) out.push({ id: `t:${t.id}`, kind: 'keep', regionId: r.id, tensionId: t.id, selector: target, weight: sev(t), text: words(`Keep this as it is. ${clause(t.suggestion.replace(/^None\.?\s*/, ''))}`), why: words(t.data, 40), lessonIds: t.lessonIds || [] });
      else out.push({ id: `t:${t.id}`, kind: 'suggestion', regionId: r.id, tensionId: t.id, selector: target, weight: sev(t), text: words(ask(t.suggestion)), why: words(`${t.suggestion} ${t.data}`, 60), lessonIds: t.lessonIds || [], candidates: (candidates || []).filter((c) => c.tensionId === t.id).map((c) => c.id), measurement: t.measurement || null });
    }
    if (r.abstain && !(r.tensions || []).some((t) => t.kind === 'abstain') && (sel || live || draft)) out.push({ id: `a:${r.id}`, kind: 'measure', regionId: r.id, selector: sel, weight: 6, text: words(`No precedent on this site. ${clause(r.novel || r.abstainStatement)}`), why: words(r.abstainStatement, 50), lessonIds: r.lessonIds || [] });
    if (p && p.reach != null && p.reach < 0.1 && !(r.tensions || []).length && (sel || live || draft)) out.push({ id: `reach:${r.id}`, kind: 'watch', regionId: r.id, selector: sel, weight: 4, text: words(`Fewer than 1 in 10 get here: about ${pct(p.reach)} on ${device}.`), why: words(`It starts at fold ${Math.round(p.fold || 0)}. Fine if it is for the few who look for it.`), lessonIds: r.lessonIds || [] });
    if (p && p.reach != null && (sel || live || draft)) out.push({ id: `r:${r.id}`, kind: 'reach', regionId: r.id, selector: sel, weight: 1, text: `≈${pct(p.reach)} get here`, why: words(`${p.confidence || 'low'} confidence · fold ${Math.round(p.fold || 0)} · ${A.label || audience} on ${device}.`), quiet: true });
  }
  for (const c of out) { const r = reading.regions.find((x) => x.id === c.regionId); if (r) attach(c, r); }
  // a live page: the reading above describes the redesign, so keep only the asks, and price the live blocks from their own depth curve at render time
  if (live) { const asks = out.filter((c) => c.kind === 'suggestion'); const pins = liveDepth ? reading.regions.filter((r) => r.id !== 'nav' && r.id !== 'footer' && locOf(r)?.heading).map((r) => attach({ id: `r:${r.id}`, kind: 'reach', regionId: r.id, selector: null, weight: 1, text: 'reach', why: words(`${liveDepth.confidence} confidence · ${liveDepth.label} on ${device} · from this page's own visitors.`), quiet: true, live: liveDepth }, r)) : []; return [...asks, ...pins].sort((a, b) => b.weight - a.weight); }
  return out.sort((a, b) => b.weight - a.weight);
}

export const audienceLine = (reading, audience) => { const A = reading.audiences?.[audience]; if (!A) return ''; const ch = (A.channelsUS?.[0] || A.channels?.[0])?.key?.replace(':', ' ') || ''; return words(`Read for ${A.label.split(' (')[0].toLowerCase()}: ${pct(A.mobileShareUS ?? A.mobileShareAll)} on mobile, mostly from ${ch}.`); };

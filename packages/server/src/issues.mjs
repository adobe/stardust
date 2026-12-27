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
// OpTel decides the issues of a page from its measured numbers (model call). Input: facts + per-section numbers measured
// by the overlay on the page's own layout. Output: issues with status, words and a probe each; figures are checked.
import { params } from './models.mjs';
import { stable } from './cache.mjs';

const SYSTEM = `You are Real Usage Data, the site's memory: you read a page through its real visitors (sampled page views). Speak the designer's language: never name products, vendors or platforms (no AEM, EDS, Edge Delivery, DA, Experience Workspace, Operational Telemetry, RUM, OpTel); say what a thing is in plain words. A designer will redesign the page from what you say, in the site's own design, by moving and regrouping its sections. Tell them, section by section, what works and what does not, for the device most visitors use.

Decide the issues. A good issue names what visitors do (or fail to do) on that section, with its number, and why it matters for this page's purpose (the traffic source tells you why visitors came). Typical issues: the conversion (a form, the main call to action) out of reach; an ask on the first screen that nobody taps; the content visitors came for buried far down; a cliff where most visitors stop; sections that stand between the visitor and the conversion and get no clicks; dead clicks. Also say what works (green) so the redesign keeps it. Speed problems (Core Web Vitals) are real but not fixable by layout: status grey, one issue at most.

Colours: red = hurts the page's purpose now; yellow = costs something; green = working, keep; grey = not a layout problem.

Rules:
- Use only the numbers given. Every number you write must be one of them (rounded as given). Never invent counts or percentages.
- One issue per section at most; 4 to 9 issues in total; every section with a red or yellow issue must be one the designer can move.
- Words: title at most 5 words; text at most 25 words, the number first; why at most 25 words (the evidence); fix at most 15 words, the move a designer would make.
- Each issue carries a probe so the same check can be run on any redesign of the page:
  {"kind":"reach","locate":L,"red":0.25,"yellow":0.4}  the share of visitors who get to L (thresholds for red / yellow; green above)
  {"kind":"fold","locate":L}                            L must sit inside the first screen
  {"kind":"after","locate":L,"below":L2}                L must come after L2 on the page (to clear the way to L2)
  {"kind":"keep","locate":L}                            a working section that must stay
  where L is {"text":"…"} copied exactly from the section's text below (a heading or a short phrase that will survive a redesign), or {"href":"#contact"} for a link, or {"block":"block-name"} for a block named in the section.
  Thresholds are shares (0..1) of visitors.

Answer with JSON only, in this shape:
<issues>{"summary":"one line, at most 20 words","issues":[{"section":3,"status":"red","title":"…","text":"…","why":"…","fix":"…","probe":{…}}]}</issues>`;

// a design that replaces a live page: the visits are that page's, laid on the design, and the site's memory comes along
const REPLACES = `

This page is a new design that will replace a live page. The visits were measured on the live page as it is today and laid on this design two ways: by depth (a section of the design gets the share of today's visitors who scrolled that far on today's page) and by part (a section that plays the role of a part of today's page gets that part's numbers: who saw it there, where it sat, its clicks). A section that is new has no measured clicks: say so, never read "no clicks" as "nobody clicks". A section deeper than today's page goes has no measured reach.

The site's memory comes with each section: what the designer meant, how the nearest thing on the site behaved, lessons learned across the site's pages, and where it abstains. Use it for the why. Where the memory abstains (no precedent), say "No precedent on this site" and propose to measure it, not a number.
- Every number must still be one given here (the memory's numbers count).
- Prefer issues that compare where a part sits today with where the design puts it (who saw it today vs who gets that far in the design).`;
const pct = (x) => `${Math.round(x * 100)}%`;
// A page whose visits were recorded on another markup (a copy of a live page): what a visit saw there may not be found here. Then a
// section's reach is a range (reach the fewest, most the most it can be), or not known (null): never 0. Said in the message, asked for in
// the instructions, and checked in what comes back (surer)
const PARTLY = `

Part of what the visits saw could not be found on this page. So some reaches are a range ("between 6% and 90%") and some are not known.
- Not known is not zero. Never say that nobody, or 0%, gets to, sees or stops before a section whose reach is a range or not known.
- Never give one end of a range as the reach. Say both ends, or leave the number out.
- Never raise an issue about how many visitors get to a section, or where they stop, from a range or from what is not known. Judge those sections by their clicks, their place on the page and their content, or leave them out.
- Clicks that could not be placed are not missing clicks: where the message says so, never say that nobody clicks in a section.
- Fewer than 4 issues is right when little is known.`;
const wide = (s) => s.most != null && s.most > s.reach; const unsure = (s) => s.reach == null || wide(s);
const between = (least, most) => (most >= 1 ? `at least ${pct(least)}` : `between ${pct(least)} and ${pct(most)}`);
const partly = (input) => !input.facts.source && (input.sections.some(unsure) || input.facts.unplaced > 0);
// Whether an issue says more of how far visitors get than is known of its section. It is not shown: its number would be the least it can be
const REACHES = /\b(reach(es|ed|ing)?|gets? (to|as far|there)|got (to|as far|there)|sees?|saw|seen|stop(s|ped)?|scroll(s|ed)?|leaves? before|arrives?)\b/i; const NOBODY = /\b(nobody|no one|no-one|none|no (visitors?|views?|visits?))\b|(?<![\d.])0 ?%/i;
export function surer(issue, sec) { if (!sec || !unsure(sec)) return true; if (issue.probe?.kind === 'reach' && issue.status !== 'green') return false;
  return ![issue.title, issue.text, issue.why].some((t) => String(t || '').split(/(?<=[.!?;])\s+/).some((s) => REACHES.test(s) && (NOBODY.test(s) || (wide(sec) && new RegExp(`(?<![\\d.])${Math.round(sec.reach * 100)} ?%`).test(s) && !s.includes(pct(sec.most)) && !/at least/i.test(s))))); }
function userMessage({ facts, sections, curve, viewport, memory }) {
  const f = facts; const mem = (n) => (memory || []).find((m) => m.section === n);
  const memLines = (m) => (m ? [`memory: intent: ${m.intent}`, m.abstain ? `memory abstains: ${m.abstain}` : `memory, nearest on the site (${m.precedent} precedent, ${m.nearest}): ${m.behaved}`, ...m.lessons.map((l) => `lesson: ${l}`)] : []);
  const today = (s) => (s.today ? `on today's page this is ${s.today.what}: seen by ${pct(s.today.seen)} there, starting at ${s.today.y}px` : s.novel ? 'new: no counterpart on today\'s page' : '');
  return [
    ...(f.source ? [`# Today's page\n${f.source.url}, ${f.source.height}px long on ${f.device}. Visits measured there. Parts of today's page this design drops: ${(f.source.dropped || []).join('; ') || 'none'}.`] : []),
    `# The page\n${f.title || ''} (${f.path}). ${f.days} days of real visits on ${f.domain}: ${f.estViews.toLocaleString('en-US')} views (${f.bundles} sampled), ${pct(f.deviceShare)} on ${f.device}. Visits from: ${f.channels.map((c) => `${c.key} ${pct(c.share)}`).join(', ')}. Bounce ${pct(f.bounce)}. Cookie banner shown to ${pct(f.consentShown)}. Core Web Vitals p75 on ${f.device}${f.source ? ' (today\'s page)' : ''}: LCP ${f.cwv.lcp ? `${(f.cwv.lcp.p75 / 1000).toFixed(1)} s` : 'n/a'}, INP ${f.cwv.inp ? `${f.cwv.inp.p75} ms` : 'n/a'}, CLS ${f.cwv.cls ? f.cwv.cls.p75.toFixed(2) : 'n/a'}.`,
    `# Where visitors stop${f.source ? ' on today\'s page' : ''} (${f.device}, first screen = ${viewport}px)\n${curve.map(([y, r, most]) => `${y}px ${most > r ? between(r, most) : pct(r)}`).join(' · ')}${curve.length < 2 && partly({ facts: f, sections }) ? '\nHow far down they get is not known: what they saw could not be found on this page.' : ''}`,
    `# Sections, top to bottom (y = where it starts on ${f.device}; reach = share of visitors who get there)\n${sections.map((s) => [
      `## section ${s.n}: ${s.heading || '(no heading)'}${s.block ? ` [block: ${s.block}]` : ''}`,
      `y ${s.y}px, height ${s.h}px, reach ${s.reach == null ? (f.source ? 'not measured (deeper than today\'s page goes)' : 'not known (what the visits saw could not be found on this page)') : wide(s) ? between(s.reach, s.most) : pct(s.reach)}${s.seen != null ? `, images seen by ${pct(s.seen)}` : ''}`,
      today(s),
      s.clicks ? `clicks${s.today ? ' (on today\'s part)' : ''}: ${pct(s.clicks.share)} of views click here${s.clicks.top.length ? ` (${s.clicks.top.map((c) => `"${c.label}" ${c.n}`).join(', ')})` : ''}` : s.novel ? 'clicks: not measured (new)' : f.unplaced > 0 ? `clicks: none found here (${pct(f.unplaced)} of the clicks on the page could not be placed on a section)` : 'clicks: none',
      s.form ? `form: seen by ${pct(s.form.seen)}, ${s.form.submits} submitted of ${s.form.n} who saw it` : '',
      s.ctas?.length ? `links: ${s.ctas.map((c) => `"${c.text}" → ${c.href}`).join('; ')}` : '',
      `text: ${s.text}`,
      ...memLines(mem(s.n)),
    ].filter(Boolean).join('\n')).join('\n\n')}`,
    'Read the page now.',
  ].join('\n\n');
}

// every number in a sentence must be one the model was given (percentages rounded, counts as given)
function allowedNumbers(input) {
  const s = JSON.stringify(input); const out = new Set();
  for (const m of s.matchAll(/-?\d+(\.\d+)?/g)) { const v = Number(m[0]); out.add(String(v)); if (v > 0 && v <= 1) out.add(String(Math.round(v * 100))); if (v > 1000) { out.add(String(Math.round(v / 1000))); out.add((v / 1000).toFixed(1)); } }
  // what the message itself shows: percentages, seconds, screens
  for (const m of userMessage(input).matchAll(/\d+(\.\d+)?/g)) out.add(String(Number(m[0])));
  return out;
}
export function checkFigures(issue, allowed) {
  const bad = []; for (const k of ['text', 'why']) for (const m of String(issue[k] || '').matchAll(/\d+(?:[.,]\d+)?/g)) { const v = String(Number(m[0].replace(',', ''))); if (!allowed.has(v)) bad.push(m[0]); }
  return bad;
}

// tolerant: the <issues> tag, code fences, prose around the JSON, trailing commas
export function parseIssues(out) {
  const inner = (out.match(/<issues>([\s\S]*?)(?:<\/issues>|$)/) || [])[1] || out;
  const a = inner.indexOf('{'); const b = inner.lastIndexOf('}'); if (a < 0 || b < a) return null;
  const body = inner.slice(a, b + 1);
  for (const t of [body, body.replace(/,\s*([}\]])/g, '$1')]) { try { const j = JSON.parse(t); if (Array.isArray(j.issues)) return j; } catch { /* next */ } }
  // one malformed spot (e.g. a stray brace) must not lose every issue: read the issue objects one by one
  const at = body.indexOf('"issues"'); if (at < 0) return null;
  const issues = []; let depth = 0; let start = -1; let inStr = false; let esc = false;
  for (let i = body.indexOf('[', at) + 1; i > 0 && i < body.length; i += 1) { const ch = body[i];
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === '{') { if (depth === 0) start = i; depth += 1; }
    else if (ch === '}') { if (depth === 0) continue; depth -= 1; if (depth === 0) { try { issues.push(JSON.parse(body.slice(start, i + 1))); } catch { /* drop this one */ } } }
    else if (ch === ']' && depth === 0) break; }
  if (!issues.length) return null;
  const summary = (body.match(/"summary"\s*:\s*"((?:[^"\\]|\\.)*)"/) || [])[1] || '';
  return { summary: summary.replace(/\\"/g, '"'), issues };
}

export function issuesRun(ctx, input) {
  return { stream: (async function* () {
    const t0 = Date.now(); let out = '';
    try {
      const stream = ctx.llm.messages.stream({ ...params(ctx, 'optel.issues'), system: input.facts.source ? [stable(SYSTEM), stable(REPLACES)] : partly(input) ? [stable(SYSTEM), stable(PARTLY)] : [stable(SYSTEM)], messages: [{ role: 'user', content: userMessage(input) }] }, { restart: true });
      for await (const e of stream) { if (e.type === 'restart') out = ''; if (e.type !== 'content_block_delta') continue; if (e.delta.type === 'thinking_delta') yield { type: 'thinking', text: e.delta.thinking }; else if (e.delta.type === 'text_delta') out += e.delta.text; }
    } catch (e) { yield { type: 'error', message: String(e?.message || e).slice(0, 300) }; return; }
    const parsed = parseIssues(out);
    if (!parsed) { await ctx.store.put('debug:issues-raw', { at: new Date().toISOString(), out }); yield { type: 'error', message: 'Real Usage Data answered in a shape I cannot read.' }; return; }
    const allowed = allowedNumbers(input); const n = new Set(input.sections.map((s) => s.n));
    const issues = (parsed.issues || []).filter((i) => n.has(i.section) && ['red', 'yellow', 'green', 'grey'].includes(i.status) && (input.facts.source || surer(i, input.sections.find((s) => s.n === i.section)))).slice(0, 10).map((i, k) => ({ ...i, id: `i${k + 1}`, unchecked: checkFigures(i, allowed) }));
    yield { type: 'issues', summary: parsed.summary || '', issues, ms: Date.now() - t0 };
  })() };
}

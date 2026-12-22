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
// Two agents answer in a thread: Stardust (the design agent: changes and design questions on this page) and OpTel (the
// site's memory: what visitors do, on this page or anywhere on the site). route() picks one; optelAgent() answers with
// tools over the whole site's data (30 days, or 3 hour by hour on a very large site; pulled once and kept), its figures checked against what the tools returned.
import { noteLlm } from './trace.mjs';
import { params } from './models.mjs';
import { stableSystem, stableTail } from './cache.mjs';
import { siteRead } from './optel.mjs';
import { suggestions } from './text.mjs';

// @OpTel / @Stardust decide; otherwise a short model call reads the request against the thread.
export async function route(ctx, { text, thread }) {
  const at = String(text).match(/@(optel|stardust|real usage data)\b/i); if (at) return /stardust/i.test(at[1]) ? 'stardust' : 'optel';
  const last = (thread.entries || []).slice(-3).map((e) => `${e.author}: ${String(e.text || '').slice(0, 200)}`).join('\n');
  try {
    const r = await ctx.llm.messages.create({ ...params(ctx, 'router'),
      system: `Two agents answer a designer in a comment thread on a web page. Pick who answers the designer's new message.
optel: the site's memory, real visitor data. Questions about what visitors do or did: numbers, reach, clicks, traffic, sources, conversions, forms, devices, speed; about this page or any other page of the site ("is there any other form on the site", "which pages convert", "why do people leave here", "how many saw this").
stardust: the design agent. Requests to change the page (move, show, make, try, fix, restyle, rewrite) and design questions about this page (how it looks, what would work better, how to fix an issue).
A request to change something because of data is stardust. A question that needs numbers to answer is optel. Agreeing to a change just described ("do it", "yes") or asking how to fix an issue is stardust. Answer with one word: optel or stardust.`,
      messages: [{ role: 'user', content: `Thread so far:\n${last || '(empty)'}\n\nDesigner's new message: ${text}` }] });
    return /optel/i.test((r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('')) ? 'optel' : 'stardust';
  } catch { return 'stardust'; }
}

const SYSTEM = `You are Real Usage Data, the site's memory: real visitor data (sampled page views, the last days: the tools say how many) for the whole site. Speak the designer's language: never name products, vendors or platforms (no AEM, EDS, Edge Delivery, DA, Experience Workspace, Operational Telemetry, RUM, OpTel); say what a thing is in plain words. A designer working on one page asks you in a comment thread. Answer with the numbers, from your tools.

- Use the tools; never guess. Every number you write must come from a tool result (rounded as given, or as a share you compute from two of them and say so).
- Views and counts are estimates from sampled views: write them rounded ("about 2,300 views").
- A form or link present on most pages (the site search in the header) is site chrome: leave it out unless asked.
- If the data cannot answer (pages with no visits, a question about intent or content you cannot see), say what is missing in one line.
- Talk to a designer: page names in plain words from their paths, no selectors, no ids unless asked.
- Sections on other pages are named from their code (#tabs-plan, #pricing-plans, .hero-marquee): call sections with no names to see them, then take every name that means the designer's section (plans: plan tab sets, plan ids, price cards). Conversion is views that clicked in the section of those that saw it, or views that went on to checkout of the page's views: say which. Price cards count clicks, not sightings: say pages where visitors clicked price cards, not pages that have them.

Answer with:
<note>the answer, number first, at most 35 words</note>
<suggest>the designer's next reply, at most 4 words</suggest>   (usually omit)
<figure>{"value":8200,"unit":"views","label":"views of this page","of":"","days":30,"sampled":164}</figure>   (only when the designer asked for one number: that number as a tool gave it, a share as its percentage; unit "%", "views", "visits", "s" or ""; label: what it counts, at most 8 words; of: the whole a share is of; days and sampled as the tool gave them; omit otherwise)
<shares>{"kind":"bar","of":"visits","parts":[{"label":"Phones","share":0.71},{"label":"Desktop","share":0.29}]}</shares>   (only when the question is open and the answer is how one whole divides, or how far down visitors get: kind "bar" (two or three parts), "pie" (more parts) or "ruler" (one part for each section down the page, the share that got that far, with "most" where a tool gives a range); every share from 0 to 1 as a tool gave it; omit otherwise)

Suggest only when the next step is unmistakable: you described a problem on this page (visitors missing, ignoring or leaving something) → "How to fix?". When in doubt, omit.`;

const TOOLS = [
  { name: 'this_page', description: 'The page the designer is on: its last read on this device (views, device share, traffic sources, bounce, sections top to bottom with reach, clicks and forms) and the issues OpTel raised. Where the page has not been read on one device yet: all its visits, read together (views, devices, what visits do and where they come from, each block top to bottom with its reach and clicks).', input_schema: { type: 'object', properties: {} } },
  { name: 'site_overview', description: 'The whole site in its last days (how many is in the result): total views, number of pages, the top pages, and the forms that sit on most pages (site chrome).', input_schema: { type: 'object', properties: {} } },
  { name: 'top_pages', description: 'Pages by views, optionally under a path prefix (e.g. /us/en/emergency-care).', input_schema: { type: 'object', properties: { prefix: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 40 } } } },
  { name: 'forms', description: 'Pages that carry a form (site chrome excluded), with how many views saw the form, filled it and submitted it. Optionally under a path prefix.', input_schema: { type: 'object', properties: { prefix: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 40 } } } },
  { name: 'page', description: 'One page of the site by path: views, mobile share, visits, bounce, top clicked targets, traffic sources, pages visitors came from and went to next, forms, sections (views that saw, clicked in, went to checkout from each), LCP / INP p75.', input_schema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } },
  { name: 'sections', description: 'Sections across the site. No names: every section name with how many pages carry it. With names (any of them, matched within the name): each page that has one, its views, views that went on to checkout, and per matching section views that saw it, clicked in it and went to checkout from it; pagesWithSection counts them all. sort: views (default), clicks or checkout, the rates only where at least 30 views were sampled.', input_schema: { type: 'object', properties: { names: { type: 'array', items: { type: 'string' } }, prefix: { type: 'string' }, sort: { type: 'string', enum: ['views', 'clicks', 'checkout'] }, limit: { type: 'integer', minimum: 1, maximum: 40 } } } },
  { name: 'find_pages', description: 'Pages whose path contains all the given words (e.g. "lifepak 35", "trade show").', input_schema: { type: 'object', properties: { text: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 40 } }, required: ['text'] } },
];
const LABEL = { this_page: 'This page', site_overview: 'The whole site', top_pages: 'Top pages', forms: 'Forms across the site', page: 'A page', find_pages: 'Looking for pages', sections: 'Sections across the site' };

const chromeForms = (site) => { const n = Object.keys(site.pages).length || 1; const count = {}; for (const p of Object.values(site.pages)) for (const k of Object.keys(p.forms)) count[k] = (count[k] || 0) + 1; return new Set(Object.entries(count).filter(([, c]) => c / n > 0.2).map(([k]) => k)); };
const under = (prefix) => (path) => !prefix || path === prefix || path.startsWith(`${prefix.replace(/\/$/, '')}/`);
const brief = (path, p) => ({ path, views: p.views, mobile: p.mobile, bounce: p.bounce });

function runTool(name, input, { site, here, path }) {
  const pages = site ? Object.entries(site.pages) : []; const limit = Math.min(input.limit || 15, 40);
  if (name === 'this_page') return here || { note: 'This page has not been read on this device yet.' };
  if (name === 'site_overview') { const chrome = chromeForms(site); return { days: site.days, views: site.views, pages: site.pageCount, top: pages.slice(0, 10).map(([k, p]) => brief(k, p)), chromeForms: [...chrome], designerPage: path }; }
  if (name === 'top_pages') return pages.filter(([k]) => under(input.prefix)(k)).slice(0, limit).map(([k, p]) => brief(k, p));
  if (name === 'forms') { const chrome = chromeForms(site);
    const rows = pages.filter(([k]) => under(input.prefix)(k)).map(([k, p]) => [k, p, Object.entries(p.forms).filter(([f]) => !chrome.has(f))]).filter(([, , f]) => f.length);
    return { pagesWithForms: rows.length, rows: rows.slice(0, limit).map(([k, p, f]) => ({ path: k, views: p.views, forms: Object.fromEntries(f) })) }; }
  if (name === 'page') { const q = String(input.path || '').replace(/^https?:\/\/[^/]+/, '').replace(/\.html$/, '').replace(/\/$/, ''); const hit = site.pages[q] || site.pages[q || '/'];
    return hit ? { path: q, ...hit } : { note: `No visits recorded for ${q} in ${site.days} days (or not among the ${pages.length} pages kept).` }; }
  if (name === 'sections') { const inPrefix = pages.filter(([k]) => under(input.prefix)(k));
    if (!site.v) return { note: 'Sections were not kept in this read of the site.' };
    const names = (input.names || []).map((x) => String(x).toLowerCase()).filter(Boolean);
    if (!names.length) { const all = {}; for (const [, p] of inPrefix) for (const [k, x] of Object.entries(p.sections || {})) { const a = (all[k] = all[k] || { pages: 0, seen: 0, clicked: 0 }); a.pages += 1; a.seen += x.seen; a.clicked += x.clicked; }
      return Object.entries(all).sort((a, b) => b[1].pages - a[1].pages).slice(0, 60).map(([k, a]) => ({ section: k, ...a })); }
    const rate = (a, b) => (b ? +(a / b).toFixed(3) : null);
    const by = input.sort === 'clicks' ? 'clickRate' : input.sort === 'checkout' ? 'checkoutRate' : null;
    // a page's click rate is its most seen matching section's
    const rows = inPrefix.map(([k, p]) => { const m = Object.entries(p.sections || {}).filter(([n]) => names.some((x) => n.toLowerCase().includes(x)));
      if (!m.length) return null; const main = m.reduce((a, b) => (b[1].seen > a[1].seen ? b : a));
      return { path: k, views: p.views, sampled: p.sampled, checkout: p.checkout, checkoutRate: rate(p.checkout, p.views), clickRate: rate(main[1].clicked, main[1].seen), sections: Object.fromEntries(m), _n: by === 'clickRate' ? main[1].sampled : p.sampled }; }).filter(Boolean);
    const ranked = by ? rows.filter((r) => r._n >= 30 && r[by] != null).sort((a, b) => b[by] - a[by]) : rows;
    return { days: site.days, pagesWithSection: rows.length, ...(by && { ranked: ranked.length, leftOut: rows.length - ranked.length }), rows: ranked.slice(0, limit).map(({ _n, ...r }) => r) }; }
  if (name === 'find_pages') { const w = String(input.text || '').toLowerCase().split(/[\s/-]+/).filter(Boolean);
    return pages.filter(([k]) => w.every((x) => k.toLowerCase().includes(x))).slice(0, limit).map(([k, p]) => brief(k, p)); }
  return { error: `no tool ${name}` };
}

// numbers the answer may use: anything a tool returned or the thread said, plus shares and roundings of them
function allowed(texts) { const out = new Set(); for (const s of texts) for (const m of String(s).matchAll(/\d+(?:\.\d+)?/g)) { const v = Number(m[0]); out.add(String(v));
  if (v > 0 && v <= 1) { out.add(String(Math.round(v * 100))); out.add((v * 100).toFixed(1)); } if (v >= 1000) { for (const r of [100, 1000]) out.add(String(Math.round(v / r) * r)); out.add(String(Math.round(v / 1000))); out.add((v / 1000).toFixed(1)); } }
  return out; }
const unchecked = (note, ok) => [...String(note).matchAll(/\d+(?:[.,]\d+)*/g)].map((m) => m[0]).filter((x) => !ok.has(String(Number(x.replace(/,/g, '')))) && !ok.has(x.replace(/,/g, '')));

// The answer's pictures (the reply in parts): one number, when one was asked (figure), or how a whole divides (shares). The model names
// them in tags beside its note; each is kept only when every number in it is one a tool returned (never the thread's, never the model's
// own): a figure no tool returned is not drawn large. A bar's and a pie's parts add to 1: what they fall short of is said as "Other",
// parts that run over are not kept.
const tagJson = (all, tag) => { const m = String(all).match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`)); if (!m) return null; try { const j = JSON.parse(m[1].trim()); return j && typeof j === 'object' && !Array.isArray(j) ? j : null; } catch { return null; } };
const said = (x, n) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const given = (v, ok) => typeof v === 'number' && Number.isFinite(v) && ok.has(String(v));
const UNITS = ['%', 'views', 'visits', 's', ''];
// With "%" the value kept is the percentage, always (the overlay draws it as it is). The model is asked for a share as its percentage and
// sometimes copies the tool's share (0.62): told the numbers as the tools wrote them (own), a value of 1 or less that is a tool's own number
// is written as its percentage (62), unless it is the percentage of a share a tool wrote (0.8 of 0.008, 1 of 0.012): that one is what was asked.
const written = (texts) => new Set(texts.flatMap((s) => [...String(s).matchAll(/\d+(?:\.\d+)?/g)].map((m) => String(Number(m[0])))));
const asPct = (v, own) => { const k = String(v); return v > 0 && v <= 1 && !!own?.has(k) && ![...own].some((x) => +x > 0 && +x <= 1 && (String(Math.round(+x * 100)) === k || (+x * 100).toFixed(1) === k)) ? +(v * 100).toFixed(2) : v; };
export function figureOf(j, ok, own = null) { if (!j || !given(j.value, ok)) return null; const label = said(j.label, 80); if (!label) return null;
  return { value: j.unit === '%' ? asPct(j.value, own) : j.value, unit: UNITS.includes(j.unit) ? j.unit : '', label, ...(said(j.of, 80) ? { of: said(j.of, 80) } : {}), ...(given(j.days, ok) && j.days > 0 ? { days: j.days } : {}), ...(given(j.sampled, ok) && j.sampled > 0 ? { sampled: j.sampled } : {}) }; }
export function sharesOf(j, ok) { if (!j || !['bar', 'pie', 'ruler'].includes(j.kind) || !Array.isArray(j.parts)) return null; const ruler = j.kind === 'ruler';
  const parts = j.parts.slice(0, ruler ? 24 : 12).map((x) => ({ label: said(x?.label, 60), share: x?.share, ...(ruler && x?.most != null ? { most: x.most } : {}) }));
  if (!parts.length || parts.length < j.parts.length || parts.some((x) => !x.label || !given(x.share, ok) || x.share < 0 || x.share > 1 || ('most' in x && (!given(x.most, ok) || x.most < x.share || x.most > 1)))) return null;
  if (!ruler) { const sum = parts.reduce((a, x) => a + x.share, 0); if (sum > 1.01) return null; if (sum < 0.99) parts.push({ label: 'Other', share: +(1 - sum).toFixed(4) }); }
  return { kind: j.kind, ...(said(j.of, 80) ? { of: said(j.of, 80) } : {}), parts }; }
// What "this page" is where no read section by section is kept: the page's data view (signals.mjs dataView, kept when the signals or a
// run read it), all its visits read together; or what an audiences skill sized. Else null (the tool says the page has not been read).
// Kept small, since it rides every later turn of the question: every block keeps its place, its reach and its clicks; the 12 blocks clicked
// most also say the 2 things clicked most in them and their 2 largest kinds of clicks that go nowhere; a block's numbers per device are
// left out (the page's devices are in its facts).
export function hereOfData(d, issues = []) { if (!d || typeof d !== 'object') return null; const read = 'all its visits, read together (not read section by section on one device yet)';
  if (Array.isArray(d.audiences)) return { read, facts: { views: d.facts?.views ?? null, sampled: d.facts?.sampled ?? null, ...(d.facts?.didNothing != null ? { didNothing: d.facts.didNothing } : {}) },
    audiences: d.audiences.slice(0, 12).map((a) => ({ label: a.label, share: a.share, sampled: a.sampled, ...(a.didNothing != null ? { didNothing: a.didNothing } : {}), ...(a.goalRate != null ? { goalRate: a.goalRate } : {}) })), issues };
  const f = d.facts; if (!f || f.views == null || !Array.isArray(d.sections)) return null;
  const named = new Set(d.sections.slice(0, 24).map((x, i) => [i, x.clicked || 0]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 12).map(([i]) => i));
  return { read, facts: { views: f.views, days: f.days ?? null, sampled: f.sampled, bounce: f.bounce, devices: f.devices, ...(f.does ? { does: f.does } : {}), ...(f.channels ? { channels: f.channels } : {}) },
    sections: d.sections.slice(0, 24).map((x, i) => ({ n: i + 1, block: x.block, ...(x.text ? { heading: said(x.text, 60) } : {}), reach: x.saw, ...(x.most != null ? { reachAtMost: x.most } : {}), clicks: x.clicked,
      ...(named.has(i) && x.targets?.length ? { clicked: x.targets.slice(0, 2).map((t) => ({ ...(t.to ? { to: said(t.to, 80) } : {}), ...(t.text ? { text: said(t.text, 40) } : {}), share: t.share })) } : {}),
      ...(named.has(i) && x.dead?.length ? { clicksThatGoNowhere: x.dead.slice(0, 2).map(({ part, share }) => ({ part, share })) } : {}) })), issues }; }

// stream: {type:'tool', label} · {type:'progress', done, total} · {type:'thinking'} · then {type:'answer', note, unchecked, figure?, shares?}
export async function* optelAgent(ctx, { url, given = false, domain, path, hourly, text, thread, here }) {
  let site = null; const seen = [JSON.stringify(thread.entries || [])];
  const messages = [{ role: 'user', content: `The designer is on ${path} (site ${domain}).\n\nThread so far:\n${(thread.entries || []).map((e) => `${e.author}: ${e.text}`).join('\n') || '(empty)'}\n\nDesigner now asks: ${text}` }];
  for (let turn = 0; turn < 6; turn += 1) {
    // the tools and the instructions are the same for every question on every site: marked where they end; and the conversation grows with
    // each tool call: its end marked, so a turn reads what the turn before sent (cache.mjs)
    const stream = ctx.llm.messages.stream({ ...params(ctx, 'optel.answer'), system: stableSystem(SYSTEM), tools: TOOLS, messages: stableTail(messages) }, { restart: true });
    for await (const e of stream) if (e.type === 'content_block_delta' && e.delta.type === 'thinking_delta') yield { type: 'thinking', text: e.delta.thinking };
    const m = await stream.finalMessage(); noteLlm(ctx, m); messages.push({ role: 'assistant', content: m.content });
    const calls = m.content.filter((b) => b.type === 'tool_use');
    if (!calls.length) { const all = m.content.map((b) => b.text || '').join(''); const suggest = suggestions((all.match(/<suggest>([\s\S]*?)<\/suggest>/) || [])[1]); const out = all.replace(/<(suggest|figure|shares)>[\s\S]*?<\/\1>/g, ''); const note = (out.match(/<note>([\s\S]*?)<\/note>/) || [])[1]?.trim() || out.trim();
      // (the pictures: only from what the tools returned, seen[0] being the thread)
      const tools = allowed(seen.slice(1)); const figure = figureOf(tagJson(all, 'figure'), tools, written(seen.slice(1))); const shares = sharesOf(tagJson(all, 'shares'), tools);
      yield { type: 'answer', note, suggest, unchecked: unchecked(note, allowed(seen)), ...(figure ? { figure } : {}), ...(shares ? { shares } : {}) }; return; }
    const results = [];
    for (const c of calls) {
      yield { type: 'tool', label: LABEL[c.name] || c.name };
      if (c.name !== 'this_page' && !site) { for await (const ev of siteRead(ctx, { url, given, domain, hourly }).stream) { if (ev.type === 'progress') yield ev; else if (ev.type === 'site') site = ev.site; else if (ev.type === 'error') { yield { type: 'answer', note: ev.message === 'nokey' ? 'I need the domain key for this site to read beyond this page.' : ev.message, unchecked: [] }; return; } } }
      const r = JSON.stringify(runTool(c.name, c.input || {}, { site, here, path })).slice(0, 20000); seen.push(r);
      results.push({ type: 'tool_result', tool_use_id: c.id, content: r });
    }
    messages.push({ role: 'user', content: results });
  }
  yield { type: 'answer', note: 'I could not settle on an answer; ask me more narrowly.', unchecked: [] };
}

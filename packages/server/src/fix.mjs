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
// "Fix the page": Stardust redesigns a page in its own design to fix the findings the designer chose.
// The context pack (rules, page as authored, blocks, tokens, design, evidence) → Claude → authored EDS sections, streamed.
// Output contract (parsed incrementally, each element emitted as soon as it closes):
//   <plan>…</plan>  <block name="sl-…"><css>…</css><js>…</js></block>*  <section id="…" from="…">…</section>+  <note>…</note>
import { params } from './models.mjs';
import { threadText, usedIds, shownOf } from './memory.mjs';
import { words } from './text.mjs';
import { findingOf, findingId, intentOf, intentId } from './findings.mjs';
import { docMended, docFinding, cssRuns } from './change-checks.mjs';
import { moduleFindings } from './block.mjs';

// The site's own rules come from its catalog (rules); the authoring format from how the site renders a redesign: a frame
// renderer takes one section's content per <section>; a site with units (catalog.renderer 'units') takes whole DA
// sections and can keep one of the page's own as it is (keep="n"), and with code allowed may change its blocks' code.
const GENERAL = `You are Stardust, the design agent. You redesign one page of a live website in that website's own design system, to fix problems its real visitor data shows and what the designer asked for in their comments. You are not restyling: the brand, the blocks, the type, the colours and the chrome stay exactly as they are. You rearrange content, regroup it into the site's existing blocks, and build a new block only when no existing block can do the job.

Hard rules:
- Same design. Use only the site's blocks and section-style tokens listed below. Invent no colours, fonts, spacing or effects.
- The header, footer and site navigation are not part of the page you write; leave them alone.
- Keep every word, heading, link, image and form of the page. Reorder and regroup freely; never rewrite, shorten or drop anything, except what a fix the designer settled on asks for (a link they asked to remove, a line they asked to cut). A band or panel that moves keeps its own styling (its section tokens) unless a fix asks otherwise.
- Copy every block's markup verbatim: same classes, same nesting of <em>/<strong>/<a>, same rows and cells. You move whole paragraphs, cells, rows and sections; you never retype them.
- What the designer already did in the comments stays on top of your page as it is (listed under "Already done"): keep the blocks, classes and elements it targets, and never undo it or do it a second time.
- The designer's rules hold: never do what they ruled out.
- A new block only when needed. Name it sl-<purpose>, give it minimal CSS that uses the site's look (its tokens), and a decorate(block) that only adds classes or wraps existing children. Never fetch, never add text that was not in the page.`;

const FORMAT_SECTION = `Authoring format (exactly the site's DA format):
- One <section> element per page section. Inside it, write the section's content as the DA document has it: default content (h2, h3, p, ul) and blocks as <div class="block-name variant">rows of <div> cells</div>, then a <div class="section-metadata"> with the rows the site uses.

Answer with these parts, in this order, and nothing else:
<plan>one line per new section, in page order, each starting with the section id exactly as in <section id>, then a colon, then what it holds and, in brackets, the issue ids it fixes: "products: the four ad products as one strip under the hero (i3)". At most 14 words per line, plain words.</plan>
<block name="sl-…"><css>…</css><js>export default function decorate(block) { … }</js></block>   (only if needed; at most 2; before any section that uses them)
<section id="short-id" from="original unit ids">…authored HTML…</section>   (all sections, in the new page order)
<note>what you changed, at most 25 words</note>`;

const FORMAT_UNITS = (code) => `Authoring format (exactly the site's DA format):
- The page is a list of units, in the new order. A unit is one section of the document, or a tabs section with its panels. Write each as one <section> element holding the DA sections exactly as the document has them: a <div> per section with its default content, its blocks (<div class="block-name variant">rows of <div> cells</div>) and its <div class="section-metadata">.
- A unit you keep exactly as it is (only its place may change): <section id="short-id" keep="n"></section>, n being its section number in the document. Keep every unit you do not need to change: it is faster and its behaviours stay as they are.
- A unit whose block takes a code change (a new variant class) is written out, not kept.

Answer with these parts, in this order, and nothing else:
<plan>one line per unit, in page order, each starting with the unit id exactly as in <section id>, then a colon, then what it holds and, in brackets, the fix ids it serves: "plans: the plan tabs right under the hero (i3)". A kept unit says "as it is". At most 14 words per line, plain words.</plan>
${code ? `<blockedit name="block" variant="new-class"><css>…</css><js>…</js></blockedit>   (only if a fix needs the block's code; before the units that use it)
` : ''}<block name="sl-…"><css>…</css><js>export default function decorate(block) { … }</js></block>   (only if needed; at most 2; before any unit that uses them)
<section id="short-id" keep="n"></section> or <section id="short-id" from="n,…">…the unit's DA sections…</section>   (all units, in the new page order)
<note>what you changed, at most 25 words</note>`;

const CODE = `Block code (you may change it here):
- Change a block's code only when a fix needs what its content cannot express (a link the block's script adds, a behaviour, a look no token gives).
- Make the change a variant: a new class on the block (\`<div class="cards stories quiet">\`) carried only by this page's instances. In <css> write only the CSS to add to the block's stylesheet, scoped to the variant (\`.cards.quiet …\`). In <js>, only if the script must change, write the whole new module: the block's code as it is, with the new behaviour behind \`block.classList.contains('quiet')\`, everything else unchanged. Leave <js> empty when CSS is enough.
- Change the base block (no variant attribute, rules without the variant class) only when the designer asked for it on every page, and say which pages it touches.
- Name the block and the change in the plan line.`;
const NO_CODE = `Block code: the site's blocks stay as they are (the designer did not allow code changes). A fix that needs a block's code is not done: say "needs block code" in its plan line and do the rest.`;

const pct = (x) => `${Math.round(x * 100)}%`;
// the top-level <div>s of an HTML string (balanced)
function topDivs(html) { const out = []; let d = 0, st = -1; const re = /<(\/?)div\b[^>]*>/g; let m;
  while ((m = re.exec(html))) { if (!m[1]) { if (d === 0) st = m.index; d += 1; } else { d -= 1; if (d === 0) out.push(html.slice(st, m.index + m[0].length)); } } return out; }
// remove one block (<div class="name">…</div>, balanced) from authored HTML
function withoutBlock(html, name) {
  const start = html.indexOf(`<div class="${name}">`); if (start < 0) return html;
  const tag = /<\/?div\b[^>]*>/g; tag.lastIndex = start; let depth = 0; let t;
  while ((t = tag.exec(html))) { depth += t[0][1] === '/' ? -1 : 1; if (depth === 0) return html.slice(0, start) + html.slice(t.index + t[0].length); }
  return html;
}
// The document's units: its sections in order, a tabs section with the panels after it (sections with a tab row) as one; the
// section holding only the page metadata is kept aside (it closes the document again when a redesign is saved)
export function unitsOf(html) {
  const secs = topDivs((html.match(/<main>([\s\S]*)<\/main>/) || [, html])[1]); const units = []; let meta = '';
  for (let i = 0; i < secs.length; i += 1) { const s = secs[i];
    if (/<div class="metadata">/.test(s) && !withoutBlock(s, 'metadata').replace(/<\/?div>|\s/g, '')) { meta = s; continue; }
    const u = { n: i + 1, html: [s] };
    if (/<div class="tabs[ "]/.test(s)) while (secs[i + 1] && /<p>tab<\/p>/i.test(secs[i + 1])) { i += 1; u.html.push(secs[i]); }
    units.push(u); }
  return { units, meta };
}
// a redesign as a DA document: the original's head and chrome, its units in the new order (kept ones as authored), its metadata last
export function redesignDoc(original, sections) {
  const { units, meta } = unitsOf(original); const body = sections.map((s) => (s.keep ? (units.find((u) => u.n === s.keep)?.html.join('') || '') : s.da ?? s.html)).join('');
  return original.replace(/<main>[\s\S]*<\/main>/, `<main>${body}${meta}</main>`);
}

// the read comes from the designer's page: OpTel's facts, the scroll curve, the sections as measured, the fixes the designer kept on
// (OpTel's issues and their own comments), whether block code may change; the site's design (blocks, tokens, the page as authored)
// is prepared once per site. threads/decisions: what is already done on the page and the designer's rules (memory.mjs)
export async function contextPack(ctx, page, read, { threads = [], decisions = {} } = {}) {
  const D = page.data; const [catalog, pg] = await Promise.all([ctx.assets.json(D.catalog), ctx.assets.json(D.page)]);
  const units = catalog.renderer === 'units'; const code = units && !!catalog.code && !!read.allowCode;
  const f = read.facts || {}; const issues = read.issues || [];
  const open = (i) => i.status === 'red' || i.status === 'yellow' || i.kind === 'comment';
  const chosen = issues.filter((i) => i.fix && open(i));
  const keep = issues.filter((i) => i.status === 'green');
  const left = issues.filter((i) => !i.fix && open(i) && i.kind !== 'comment' && i.state !== 'done');
  const upTo = (r, most) => (most > r ? `${pct(r)} to ${pct(most)}` : pct(r)); // (a range where part of what the visits saw is not on this page)
  const curve = (read.curve || []).filter((c, i, a) => i === 0 || i === a.length - 1 || i % 2 === 0).map(([y, r, most]) => `${y}px ${upTo(r, most)}`).join(' · ');
  const secs = (read.sections || []).map((s) => `- section ${s.doc || s.n} "${s.heading || s.text?.slice(0, 50) || ''}": starts at ${s.y}px, ${s.reach == null ? 'how many visitors get there is not known' : `${upTo(s.reach, s.most)} of visitors get there`}${s.clicks ? `, ${pct(s.clicks.share)} click in it` : ''}`).join('\n');
  // a picture as its image alone (its sources repeat the same URL): less to read, less to copy; kept units are saved as authored
  const lean = (h) => (units ? h.replace(/<picture>(?:\s*<source\b[^>]*>)*\s*(<img\b[^>]*>)\s*<\/picture>/g, '<picture>$1</picture>') : h);
  const used = (b) => !units || b.uses > 0;
  const blocks = catalog.blocks.map((b) => [`### ${b.name} (used ${b.uses}× on the ${units ? 'page' : 'site'})`, b.about, b.variants?.length ? `Variants in use: ${b.variants.join(', ')}` : '', b.example ? `Example (${b.example.from}):\n${lean(b.example.html)}` : '',
    code && used(b) && b.code ? `Its code, blocks/${b.name}/${b.name}.js:\n\`\`\`js\n${b.code.js}\n\`\`\`\nblocks/${b.name}/${b.name}.css:\n\`\`\`css\n${b.code.css}\n\`\`\`` : ''].filter(Boolean).join('\n')).join('\n\n');
  const tokens = Object.entries(catalog.tokens).map(([k, v]) => `- ${k}: ${v}`).join('\n');
  const doc = withoutBlock(pg.html.replace(/^[\s\S]*?<main>|<\/main>[\s\S]*$/g, ''), 'metadata').replace(/^\s*<div>\s*<\/div>/, '').trim();
  const pageText = units ? unitsOf(pg.html).units.map((u) => `<!-- section ${u.n}${u.html.length > 1 ? `: the tabs with its ${u.html.length - 1} panels (sections ${u.n}–${u.n + u.html.length - 1}), one unit` : ''} -->\n${u.html.join('\n')}`).map(lean).join('\n\n') : doc;
  const fixLine = (i) => (i.kind === 'comment' ? `- ${i.id} [the designer's comment on ${i.title}] The designer ${i.decided ? 'settled on' : 'asked for'}: ${i.fixText}`
    : `- ${i.id} [section ${i.section}] ${i.title}: ${i.text}${i.fixText ? ` ${i.decided ? 'The designer settled on' : 'Suggested'}: ${i.fixText}` : ''}`);
  const done = doneOnPage(threads, decisions); const rules = designerRules(decisions);
  const user = [
    `# The page\n${page.name}. ${f.days} days of real visits: ${(f.estViews || 0).toLocaleString('en-US')} views, ${pct(f.deviceShare || 0)} on ${f.device === 'mobile' ? 'phones' : f.device}; visits from ${(f.channels || []).map((c) => `${c.key} ${pct(c.share)}`).join(', ')}.`,
    `# Where visitors stop (${f.device}; share still on the page at each depth)\n${curve}\n\nThe page's sections now:\n${secs}`,
    `# Fix these (the designer kept them on). Cite their ids in the plan. Where the designer settled on a fix in the comments, make that fix; a suggestion is Real Usage Data's, a starting point: decide the fix yourself.\n${chosen.map(fixLine).join('\n')}`,
    done ? `# Already done in the comments (stays on top of your page as it is: CSS by class, edits by selector; a section moved here is placed by your new order, so place it as it says)\n${done}` : '',
    rules ? `# The designer's rules (said in the comments; they hold here)\n${rules}` : '',
    keep.length ? `# Working (scored again after your redesign: do not push these down)\n${keep.map((i) => `- ${i.id} [section ${i.section}] ${i.text}`).join('\n')}` : '',
    left.length ? `# Left as is by the designer (do not optimise for these)\n${left.map((i) => `- ${i.id} [section ${i.section}] ${i.title}`).join('\n')}` : '',
    `# The page as authored (DA document${units ? ', by section number' : ''}, page metadata left out)\n${pageText}`,
    `# Blocks you can use\n${blocks}`,
    `# Section-style tokens (section-metadata Style row)\n${tokens}\nMost used on the ${units ? 'page' : 'site'}: ${catalog.tokenUse.slice(0, 30).join(', ')}`,
    `# Design system (summary)\n${catalog.design.slice(0, 6000)}`,
    `Redesign the page now. ${f.device === 'mobile' ? 'Phones first. ' : ''}Same design.`,
  ].filter(Boolean).join('\n\n');
  const device = f.device === 'mobile' ? 'Phones first: most visitors are on a 390 px phone. Judge every decision by what a thumb-scrolling visitor sees on screens 1 and 2.' : `Most visitors are on ${f.device || 'desktop'}: judge every decision by what they see on the first two screens.`;
  const system = [GENERAL, `- ${device}`, catalog.rules?.length ? `\nThis site:\n${catalog.rules.map((r) => `- ${r}`).join('\n')}` : '', units ? `\n${code ? CODE : NO_CODE}` : '', `\n${units ? FORMAT_UNITS(code) : FORMAT_SECTION}`].filter(Boolean).join('\n');
  const info = { fixes: chosen.length, done: done ? done.split('\n- ').length : 0, code, sections: (read.sections || []).length, blocks: catalog.blocks.length, views: f.estViews || 0, device: f.device };
  return { system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }], user, chosen, read: info, catalog, pg };
}

// the changes kept on the page now (every comment's change that is shown): what it is, from the thread's record, and its CSS
function doneOnPage(threads, decisions) { const out = [];
  for (const t of threads) { const rec = decisions[t.id]; const byId = Object.fromEntries((rec?.changes || []).map((c) => [c.proposal, c]));
    for (const e of t.entries) { const pr = e.proposal; if (!pr || !shownOf(pr)) continue; const c = byId[pr.id];
      const css = (pr.ops || []).filter((o) => o.op === 'style').map((o) => o.css).join('\n').trim(); const other = (pr.ops || []).filter((o) => o.op !== 'style');
      out.push(`- ${rec?.target || t.label || t.title || 'part of the page'}: ${c?.what || words(pr.note || e.text, 18)}${c?.intent ? ` (why: ${c.intent})` : ''}${css ? `\n  CSS: ${css.slice(0, 1200).replace(/\s+/g, ' ')}` : ''}${other.length ? `\n  edits: ${other.map((o) => `${o.op} ${o.target || o.parent || ''}`.trim()).slice(0, 6).join('; ')}` : ''}`); } }
  return out.join('\n'); }
// what the designer said holds: preferences and what they ruled out, from every comment's record
function designerRules(decisions) { const prefs = new Set(), out = new Set();
  for (const rec of Object.values(decisions || {})) { (rec.prefs || []).forEach((p) => prefs.add(p)); (rec.ruledOut || []).forEach((x) => out.add(x)); }
  return [...[...prefs].map((p) => `- ${p}`), ...[...out].map((x) => `- ruled out: ${x}`)].join('\n'); }

// Incremental parser: feed text deltas, get completed parts.
export function partsParser() {
  let buf = ''; let planSent = 0;
  const attr = (s, n) => (s.match(new RegExp(`${n}="([^"]*)"`)) || [])[1] || '';
  return (delta) => {
    buf += delta; const out = [];
    // the plan streams line by line while it is written
    const ps = buf.indexOf('<plan>');
    if (ps >= 0) { const pe = buf.indexOf('</plan>', ps); const body = buf.slice(ps + 6, pe >= 0 ? pe : buf.length); const lines = body.split('\n'); const complete = pe >= 0 ? lines : lines.slice(0, -1);
      for (let i = planSent; i < complete.length; i += 1) if (complete[i].trim()) out.push({ type: 'plan', line: complete[i].trim().replace(/^[-*]\s*/, '') });
      planSent = Math.max(planSent, complete.length); }
    for (;;) {
      const m = buf.match(/<(blockedit|block|section|note)\b([^>]*)>([\s\S]*?)<\/\1>/); if (!m) break;
      const [all, tag, attrs, inner] = m; buf = buf.slice(0, m.index) + buf.slice(m.index + all.length).replace(/^\s+/, '');
      const code = { css: (inner.match(/<css>([\s\S]*?)<\/css>/) || [])[1]?.trim() || '', js: (inner.match(/<js>([\s\S]*?)<\/js>/) || [])[1]?.trim().replace(/^```(?:js|javascript)?\s*|```$/g, '') || '' };
      if (tag === 'block') out.push({ type: 'block', name: attr(attrs, 'name'), ...code });
      else if (tag === 'blockedit') out.push({ type: 'blockedit', name: attr(attrs, 'name'), variant: attr(attrs, 'variant'), ...code });
      else if (tag === 'section') out.push({ type: 'section', id: attr(attrs, 'id') || `s${Math.random().toString(36).slice(2, 6)}`, from: attr(attrs, 'from'), keep: Number(attr(attrs, 'keep')) || null, html: inner.trim() });
      else out.push({ type: 'note', text: inner.trim() });
    }
    return out;
  };
}

// "Fix the page" lists what there is to fix, one row per comment that has something: OpTel's open issues, and the designer's own
// comments with a change kept or a request open. A row is done (a change kept on the page already does it: nothing for the
// redesign but to keep it), to do (the fix the comment settled on; for an issue nobody discussed, OpTel's suggestion, which
// Stardust makes its own in the run), or to do with block code (it needs a change to a block's code). One short call reads the
// comments that changed since the last list; each answer is kept by the comment's entries and changes on the page.
// cache: { [threadId]: { key, state, text, code } }
const FIXES = `A designer works on a web page with two agents: Real Usage Data (visitor data), which found issues, and Stardust (a design agent that changes the page). Each comment is a thread pinned to part of the page: a Real Usage Data issue the designer discussed, or a comment of the designer's own. For each thread, say where it stands:
- "done": a change on the page (not hidden) already does what the thread wanted; the fix is that change.
- "todo": the thread settled on a fix not on the page yet: what the designer asked for, or a suggestion of Stardust's they agreed to.
- "none": nothing settled (only questions, or ideas the designer turned down).
For done and todo, the fix in at most 15 words, plain words (no product or platform names), imperative ("Move the plan tabs under the hero"). code: true when the fix needs a change to a block's code (its script or its stylesheet), not just moving or editing content: a link the block's script adds, a behaviour, a look the content cannot carry.

Answer with JSON only: {"<thread id>": {"state": "done" | "todo" | "none", "fix": "…", "code": false}}`;

export async function fixList(ctx, { threads, decisions = {}, views, cache = {} }) {
  const issue = (t) => t.kind === 'issue' && (t.status === 'red' || t.status === 'yellow');
  const talked = (t) => t.entries.some((e) => e.author === 'designer' || e.proposal);
  const keyOf = (t) => `${t.entries.length}:${t.entries.filter((e) => e.proposal && shownOf(e.proposal)).map((e) => e.proposal.id).join(',')}`;
  const rows = threads.filter((t) => !t.resolved && t.kind !== 'redesign' && t.kind !== 'answer' && (issue(t) || (t.kind !== 'issue' && talked(t))));
  const ask = rows.filter((t) => talked(t) && cache[t.id]?.key !== keyOf(t));
  if (ask.length && ctx.llm) {
    const used = usedIds(views);
    const msg = ask.map((t) => { const rec = decisions[t.id];
      const head = t.kind === 'issue' ? `Real Usage Data's issue "${t.title}"${t.fixText ? ` (Real Usage Data suggested: ${t.fixText})` : ''}` : `the designer's comment on ${rec?.target || t.label || 'part of the page'}`;
      return `## Thread ${t.id}: ${head}\n${threadText(t, used)}${rec?.changes?.length ? `\nRecorded changes: ${rec.changes.map((c) => c.what).join('; ')}` : ''}${rec?.ruledOut?.length ? `\nRuled out: ${rec.ruledOut.join('; ')}` : ''}${rec?.open ? `\nStill wants: ${rec.open}` : ''}`; }).join('\n\n');
    try { const r = await ctx.llm.messages.create({ ...params(ctx, 'stardust.fixes'), system: FIXES, messages: [{ role: 'user', content: msg }] });
      const out = (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
      const j = JSON.parse(out.replace(/^```(json)?\s*|```$/g, ''));
      for (const t of ask) { const a = j[t.id] || {}; const state = ['done', 'todo'].includes(a.state) && typeof a.fix === 'string' && a.fix.trim() ? a.state : 'none';
        cache[t.id] = { key: keyOf(t), state, text: state === 'none' ? null : words(a.fix, 16), code: state === 'todo' && !!a.code }; } } catch (e) { console.error('[fixes]', e?.message || e); } }
  const fixes = [];
  for (const t of rows) { const c = talked(t) ? cache[t.id] : null; const title = t.kind === 'issue' ? t.title : decisions[t.id]?.target || t.label || 'Your comment';
    const base = { threadId: t.id, kind: t.kind === 'issue' ? 'issue' : 'comment', status: t.kind === 'issue' ? t.status : null, title };
    if (c && c.state !== 'none') fixes.push({ ...base, text: c.text, from: 'comments', state: c.state, code: c.code });
    else if (t.kind === 'issue') fixes.push({ ...base, text: t.fixText || '', from: 'optel', state: 'todo', code: false }); }
  return { fixes, cache };
}

// A unit is streamed as authored (DA media URLs) and shown as delivered (catalog.media); a kept unit is the page's own, by number.
// What the run's model wrote is read before any of it is streamed to the page or kept: a section as any document of sections is (mended
// tag by tag, then read: change-checks.mjs docMended, docFinding; the mended one goes on), a new block's CSS and a block edit's CSS as any
// style sheet (cssRuns), a new block's module as a new block's module is (block.mjs moduleFindings). '' when the part goes on, else why
// it is left out, in a few words
export function partLeftOut(p) {
  if (p.type === 'block' || p.type === 'blockedit') { const what = `${p.type === 'block' ? 'the new block' : 'the change to the block'} ${String(p.name || '').slice(0, 60)}`.trim(); if (cssRuns(p.css)) return `${what}: its CSS runs or loads something`;
    const w = p.type === 'block' && p.js ? moduleFindings(p.js) : []; return w.length ? `${what}: its module ${w[0]}` : ''; }
  if (p.type === 'section') { const m = docMended(p.html); const no = docFinding(m.html, 200000); if (no) return `a section: ${no}`; p.html = m.html; }
  return ''; }
export function fixRun(ctx, page, { read: readIn, id, threads, decisions }) {
  return { stream: (async function* () {
    const t0 = Date.now(); const req = params(ctx, 'stardust.fix'); const res = { id, page: page.id, issueIds: (readIn.issues || []).filter((i) => i.fix).map((i) => i.id), at: new Date().toISOString(), plan: [], blocks: [], edits: [], sections: [], note: '', ms: 0, model: req.model };
    const { system, user, chosen, read, catalog, pg } = await contextPack(ctx, page, readIn, { threads, decisions });
    const units = catalog.renderer === 'units' ? unitsOf(pg.html).units : null; res.units = !!units; res.code = read.code;
    const shown = (h) => (catalog.media ? h.replace(/https:\/\/content\.da\.live\/[^"'\s)]+/g, (u) => catalog.media[u] || u) : h);
    // a kept number inside a unit (a tab panel) stands for its unit
    const unitOf = (n) => units?.find((u) => n >= u.n && n < u.n + u.html.length) || null;
    yield { type: 'start', id, chosen: chosen.map((f) => f.id), contextChars: user.length, read };
    const parse = partsParser(); let first = null;
    try {
      const stream = ctx.llm.messages.stream({ ...req, system, messages: [{ role: 'user', content: user }] });
      for await (const e of stream) {
        if (e.type !== 'content_block_delta') continue;
        if (e.delta.type === 'thinking_delta') { yield { type: 'thinking', text: e.delta.thinking }; continue; }
        if (e.delta.type !== 'text_delta') continue;
        if (first == null) { first = Date.now() - t0; yield { type: 'writing', ms: first }; }
        for (const p of parse(e.delta.text)) {
          { const no = partLeftOut(p); if (no) { const line = `Left out, not kept: ${no}`; res.plan.push(line); yield { type: 'plan', line, ms: Date.now() - t0 }; continue; } }
          if (p.type === 'plan') res.plan.push(p.line); else if (p.type === 'block') res.blocks.push(p); else if (p.type === 'note') res.note = p.text;
          else if (p.type === 'blockedit') { if (!read.code) continue; res.edits.push(p); }
          else if (p.type === 'section') { const u = units && p.keep ? unitOf(p.keep) : null;
            if (u) { res.sections.push({ id: p.id, keep: u.n }); yield { type: 'section', id: p.id, keep: [u.n], html: '', ms: Date.now() - t0 }; continue; }
            res.sections.push({ id: p.id, from: p.from, da: p.html, html: shown(p.html) }); yield { ...p, keep: null, html: shown(p.html), ms: Date.now() - t0 }; continue; }
          yield { ...p, ms: Date.now() - t0 };
        }
      }
      const m = await stream.finalMessage(); res.usage = m.usage; res.stop = m.stop_reason;
    } catch (e) { yield { type: 'error', message: String(e?.message || e).slice(0, 300) }; }
    res.ms = Date.now() - t0; res.firstTextMs = first;
    await ctx.store.put(`redesign:${page.id}:${id}`, res);
    yield { type: 'done', id, ms: res.ms, sections: res.sections.length, blocks: res.blocks.length, edits: res.edits.length, usage: res.usage || null };
  })() };
}

// ---------- Fix the page onto findings and intents (DESIGNER.md, step 11) ----------
// The prepared run stays (its catalogue, its renderer), but what it rests on is kept as the other outputs keep theirs: the issues the creator
// kept to fix become findings of the page (source optel, kind friction, one id per issue's section and title, so a read again keeps the same
// ids), the run's purpose a chosen intent resting on them, and what the run made a record. The define stage and recall see them.
export const FIX_SOURCE = 'fix-the-page';
export function issuesAsFindings(issues, { path = '/', site = null, at = new Date().toISOString() } = {}) {
  return (Array.isArray(issues) ? issues : []).filter((i) => i && i.fix && i.title && ['red', 'yellow'].includes(i.status)).slice(0, 10).map((i) => findingOf({
    id: findingId(FIX_SOURCE, site, path, i.section, i.title), source: { kind: 'optel', id: FIX_SOURCE, at, label: 'Real Usage Data' }, kind: 'friction',
    says: words(`${i.title}${i.text ? `: ${i.text}` : ''}`, 60), where: { site: site || undefined, page: path, part: Number.isFinite(+i.section) ? `section ${+i.section}` : undefined },
    strength: 'estimated' })).filter((f) => !f.error);
}
// the intent of a Fix the page run: to fix the issues kept, resting on their findings
export const fixIntent = (findings, { pid, path = '/', site = null }) => intentOf({ id: intentId(FIX_SOURCE, pid, ...findings.map((f) => f.id).sort()), says: `Fix the page for ${findings.length} issue${findings.length === 1 ? '' : 's'} its visitors show: ${findings.map((f) => f.says.split(':')[0]).join('; ')}`.slice(0, 600),
  reach: 'page', where: { site: site || undefined, page: path }, rests: findings.map((f) => f.id), source: 'proposed', status: 'chosen' });

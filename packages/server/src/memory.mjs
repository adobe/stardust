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
// The page's memory across comments (docs/MEMORY.md). Each comment thread is its own conversation; this is what one thread
// knows of the others: what the designer asked there, what changed and why, what they ruled out, what they said they prefer.
//   decisions  one record per thread, written by a short model call after each reply (remember), kept by the memory's store
//              (memorydb.mjs: the signed-in person's, in the database; without one, under decisions:<page>)
//   ledger     the page as the designer has shaped it so far, built at reply time from every other thread and its record,
//              with each change's status as it is now (on the page, hidden, in a version); without a record the thread's own
//              words and the changes' notes stand in
//   site       the other pages of the same site (OpTel's domain, so copies of a page count as the site) the memory has seen for
//              this person (memorydb.mjs sitePages): their preferences, and what was decided on the same block, with its CSS (siteLedger)
import { params } from './models.mjs';
import { GENERAL } from './prefs.mjs';
import { words } from './text.mjs';

const clip = (s, n = 400) => String(s ?? '').slice(0, n);
export const shownOf = (pr) => pr.shown ?? !pr.discarded; // as the overlay reads it
// a change made for every page of the site (PROMPT-SCOPE-LEVELS.md): the block's code, or the site's shared styles
const reachText = (pr) => (pr.reach?.level === 'block' ? `for every page: the ${pr.reach.block} block's code` : pr.reach?.level === 'variant' ? `for every page: the ${pr.reach.block} block's code, variant ${(pr.reach.classes || []).join(' ')}` : pr.reach?.level === 'style' ? 'for every page: the site\'s shared styles' : '');

const SYSTEM = `You keep a design tool's memory of one comment thread on a web page. A designer pins a comment to part of the page and talks there with Stardust (a design agent that changes the page) and Real Usage Data (visitor data). Read the thread and record what it decided, in plain words a designer would use.

Answer with JSON only:
{"target":"what the comment is about, at most 8 words (e.g. the hero's main button)",
 "changes":[{"proposal":"<proposal id>","what":"at most 15 words: which element, which property, from what to what where the thread or CSS says","intent":"at most 12 words: why, in the designer's terms, or empty"}],
 "ruledOut":["at most 15 words each: something the designer rejected or said not to do, with their reason if given"],
 "prefs":["at most 12 words each: a preference the designer stated that would hold beyond this element (e.g. no sticky bars on phones)"],
 "open":"at most 15 words: what the designer still wants and has not got, or empty"}

Rules: one entry in changes per proposal listed, in order. Only the designer's own words make ruledOut and prefs; never infer a preference from a change they merely kept. Keep their scope exactly: a rule they gave for phones stays a rule for phones, one about this section stays about this section. What they say here is kept for the part this comment is about: when their own words say it holds wider (on every page, across the site, everywhere), keep those words in the entry; never add such words yourself. Say a thing once: not as a preference and again as something ruled out. Empty lists when there is nothing.`;

// the thread as the memory reads it: who said what, each change with its id, status and CSS
export function threadText(t, used) {
  const WHO = { designer: 'Designer', optel: 'Real Usage Data', stardust: 'Stardust', memory: 'Real Usage Data' };
  return t.entries.map((e) => { const line = `${WHO[e.author] || e.author}: ${clip(e.text, 600)}`; const pr = e.proposal; if (!pr) return line;
    const css = cssOf(pr);
    return `${line}\n  [proposal ${pr.id}${pr.kind ? `, ${pr.kind}` : ''}: ${shownOf(pr) ? 'on the page' : 'hidden by the designer'}${used.has(pr.id) ? ', kept in a version' : ''}${reachText(pr) ? `, ${reachText(pr)}` : ''}]${css ? `\n  CSS: ${clip(css, 1200)}` : ''}`; }).join('\n');
}
export const usedIds = (views) => new Set((views || []).flatMap((v) => (v.patches || []).map((p) => p.id)));
// a change's status as it is now: hidden, kept in a version, or on the page
const statusOf = (views) => { const used = usedIds(views); const versionOf = (id) => (views || []).find((v) => v.kind === 'version' && (v.patches || []).some((p) => p.id === id))?.name;
  return (pr) => (!shownOf(pr) ? 'tried, then hidden' : used.has(pr.id) ? `kept${versionOf(pr.id) ? ` in "${versionOf(pr.id)}"` : ''}` : 'on the page'); };
const cssOf = (pr) => (pr.ops || []).filter((o) => o.op === 'style').map((o) => o.css).join('\n');

// After a reply: the thread's record, rewritten from the whole thread (so a record is never older than its thread's last reply),
// handed to keep(rec) to be stored (the memory's saveDecision). The ledger works without a record.
export async function remember(ctx, { keep, thread: t, views }) {
  if (!ctx.llm || !t?.entries?.some((e) => e.author === 'designer')) return;
  const head = `Comment pinned to ${t.label || t.title || t.selector || 'the page'}${t.kind === 'issue' ? ` (Real Usage Data issue: ${t.title})` : ''}.`;
  const r = await ctx.llm.messages.create({ ...params(ctx, 'stardust.memory'), system: SYSTEM, messages: [{ role: 'user', content: `${head}\n\n${threadText(t, usedIds(views))}` }] });
  const out = (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  const j = JSON.parse(out.replace(/^```(json)?\s*|```$/g, ''));
  const list = (a, n) => (Array.isArray(a) ? a : []).map((x) => words(x, n)).filter(Boolean).slice(0, 6);
  const rec = { threadId: t.id, at: new Date().toISOString(), entries: t.entries.length, target: words(j.target, 10), block: t.block || null,
    changes: (Array.isArray(j.changes) ? j.changes : []).filter((c) => c?.proposal).slice(0, 12).map((c) => ({ proposal: clip(c.proposal, 60), what: words(c.what, 18), intent: words(c.intent, 14) })),
    ruledOut: list(j.ruledOut, 18), prefs: list(j.prefs, 14), open: words(j.open, 18) };
  await keep(rec); return rec;
}

// The other comments on the page, newest last, as the reply's context. Empty when the designer has done nothing elsewhere.
// (a preference is told where it holds, prefs.mjs: one stated in a comment on a block is that block's, so another block's comment is not
// told it, unless the designer's own words said every page; blocks: for a request about the whole page, the blocks it touches)
export function ledger({ threads, decisions = {}, views, current, blocks = null }) {
  const status = statusOf(views); const mine = threads.find((t) => t.id === current)?.block || decisions[current]?.block || null;
  const holds = (b, p) => GENERAL.test(p) || !b || (current ? b === mine : !blocks || blocks.includes(b));
  const last = (t) => t.entries[t.entries.length - 1]?.at || t.createdAt || '';
  const worked = threads.filter((t) => t.id !== current && t.kind !== 'answer' && t.entries.some((e) => e.author === 'designer' || e.proposal)).sort((a, b) => last(a).localeCompare(last(b))).slice(-20);
  const lines = []; const prefs = new Set();
  for (const t of worked) { const rec = decisions[t.id]; const byId = Object.fromEntries((rec?.changes || []).map((c) => [c.proposal, c]));
    const asked = t.entries.filter((e) => e.author === 'designer' && e.text).map((e) => `"${words(e.text, 25)}"`).slice(-2).join(' then ');
    const where = rec?.target || t.label || t.title || 'part of the page';
    lines.push(`- ${where}${t.selector ? ` (\`${clip(t.selector, 120)}\`${t.block ? `, block ${t.block}` : ''})` : ''}${t.kind === 'issue' ? `, on Real Usage Data's issue "${t.title}"` : ''}${t.resolved ? ', resolved' : ''}${asked ? `. Designer: ${asked}` : ''}`);
    for (const e of t.entries) { const pr = e.proposal; if (!pr) continue; const c = byId[pr.id];
      lines.push(`  · ${status(pr)}: ${c?.what || words(pr.note || e.text, 18)}${c?.intent ? ` (why: ${c.intent})` : ''}${reachText(pr) ? ` (${reachText(pr)})` : ''}`); }
    for (const x of rec?.ruledOut || []) lines.push(`  · ruled out: ${x}`);
    if (rec?.open) lines.push(`  · still wants: ${rec.open}`);
    for (const p of rec?.prefs || []) if (holds(t.block || rec?.block || null, p)) prefs.add(p); }
  // preferences stated in this thread count too, though its own words are already in the message
  for (const p of decisions[current]?.prefs || []) prefs.add(p);
  if (!lines.length && !prefs.size) return '';
  return [lines.length ? `Elsewhere on this page, the designer's other comments (oldest first):\n${lines.join('\n')}` : '',
    prefs.size ? `Preferences the designer has stated that hold here${mine ? ` (for the ${mine} block, or for every page in their own words)` : ''}:\n${[...prefs].map((p) => `- ${p}`).join('\n')}` : ''].filter(Boolean).join('\n\n');
}

// The other pages of the site, for this thread: what was decided on the same block (with its CSS: the way to bring it here exactly),
// then a few other changes kept there, newest first, then every preference stated there. pages: [{ name, threads, decisions, views }].
export function siteLedger({ pages, block, site, max = 12 }) {
  const same = [], other = [], prefs = new Set();
  for (const pg of pages) { const status = statusOf(pg.views);
    for (const t of pg.threads || []) { const rec = pg.decisions?.[t.id]; const b = t.block || rec?.block || null; const byId = Object.fromEntries((rec?.changes || []).map((c) => [c.proposal, c]));
      for (const p of rec?.prefs || []) if (GENERAL.test(p) || (block && b === block)) prefs.add(p); // (the same block's, or said for every page: prefs.mjs)
      const at = `${pg.name}, ${rec?.target || t.label || t.title || 'part of the page'}${b ? ` (block ${b})` : ''}`; const mine = !!(block && b === block);
      // a change made for every page (a block's code, the shared styles) is listed from the site's own store (siteChangesText), not here
      for (const e of t.entries) { const pr = e.proposal; if (!pr || pr.reach) continue; const st = status(pr); if (!mine && st === 'tried, then hidden') continue; const c = byId[pr.id];
        const line = `- ${at}: ${st}: ${c?.what || words(pr.note || e.text, 18)}${c?.intent ? ` (why: ${c.intent})` : ''}`;
        if (mine) { const css = cssOf(pr); same.push(`${line}${css ? `\n  its CSS there: ${clip(css, 1500).replace(/\n/g, ' ')}` : ''}`); } else other.push({ at: e.at || '', line }); }
      if (mine) for (const x of rec?.ruledOut || []) same.push(`- ${at}: ruled out: ${x}`); } }
  const rest = other.sort((a, b) => b.at.localeCompare(a.at)).slice(0, Math.max(0, max - same.length)).map((x) => x.line);
  if (!same.length && !rest.length && !prefs.size) return '';
  return [same.length ? `On other pages of this site (${site}), the same block as this element (${block}):\n${same.slice(0, max).join('\n')}` : '',
    rest.length ? `Other changes the designer made on other pages of this site (newest first):\n${rest.join('\n')}` : '',
    prefs.size ? `Preferences the designer has stated on other pages of this site that hold here (for ${block ? `the ${block} block, or for ` : ''}every page in their own words):\n${[...prefs].map((p) => `- ${p}`).join('\n')}` : ''].filter(Boolean).join('\n\n');
}

// The changes made for every page of the site from other pages (the site's store, handlers.mjs siteChanges), as the reply's context: they are
// on this page already. changes: [{ proposalId, page, pageUrl, level, block, ops, note, shown }]; pid: this page, whose own are in the ledger.
export function siteChangesText(changes, pid, max = 10) {
  const lines = (changes || []).filter((c) => c.page !== pid && c.shown !== false).slice(-max).map((c) => { const css = cssOf(c); let where = ''; try { where = new URL(c.pageUrl).pathname; } catch {}
    return `- ${reachText(c)}: ${words(c.note || 'a change', 18)}${where ? ` (made on ${where})` : ''}${css ? `\n  its CSS: ${clip(css, 1500).replace(/\n/g, ' ')}` : ''}`; });
  return lines.length ? `Changes the designer made for every page of this site, from other pages; they are on this page already, so build on them rather than making them again:\n${lines.join('\n')}` : '';
}

// What Stardust does with the ledger: one design, many comments.
export const MEMORY_RULES = `The designer is shaping this page across several comments, and the site across pages; the message says what they did in the other comments ("Elsewhere on this page") and on other pages ("On other pages of this site"). It is one design:
- A change is for what they asked about, nothing wider. Only where they said a change was for a kind of element ("all the buttons", "every card") does that kind get the same treatment here; then say so in a few words ("same pill as the hero button"). A change they made for one element does not set a rule for others.
- Never offer what they ruled out or hid. If they now ask for it themselves, do it, and name the rule it breaks in a few words ("an exception to your no-sticky rule").
- If the request would undo a change they kept, or defeat its purpose (pushing down what they brought up, competing with what they made the one primary action), ask one short question that names that change, no patch, unless their words already show they know.
- The other pages of the site ("On other pages of this site"): a change they made there for a block (they said it was for the block, or made it at the block's reach) holds here too; follow it and say so ("as on the business hub"). A change made there for that page is a precedent, not a rule: bring it over only when asked (the CSS there shows how). Never offer to widen a change to more elements or pages.
- A change made for every page ("Changes the designer made for every page of this site": a block's code, the shared styles) is already on this page: never make it again here, build on it, and when a request here would undo it, say so in one short question.
- Their other work ("Earlier work on this page": variants, new pages, the block's board; the blocks "as worked on elsewhere"): a discarded draft is a fact about that draft, never a dislike of its kind; what the check took back was broken as drawn, not to be made the same way again; what they saved is kept. Precedents, never rules that widen a change.`;

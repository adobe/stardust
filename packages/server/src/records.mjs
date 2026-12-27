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
// What every action leaves for the next (docs/MEMORY.md, "Records for every action" and "The memory brief"):
//   record   one per event of an action (a run made something, a draft saved, discarded, taken back by the gate, a look shown again, an
//            intent chosen): { id, at, by, scope: { site, page, path, block, from }, action, step, intent, findings, changes: [{ what, kind,
//            status, why, on, block }], ruledOut, prefs, open, ref: { set, thread, branch, pr, repo } }. Statuses are facts the server writes from what the
//            action did; a small model call (words) gives only the words, with the comment memory's rules. Records are history: a change's
//            status now is its last record's (fold). A change is named by the board's node id (`on`: variant:<path>, look:<block>:<class>,
//            block:<name>, page:<path>). An outcome's record (action outcome) says what a change did once measured: its change's why is the
//            outcome in words, its outcome the numbers ({ probe, measure, before, after, sampled, verdict, sure }); it changes no status.
//   brief    what an action reads of them (briefText): the rules for using memory, this page's work and where it stands, the blocks'
//            history across the site (precedents), what was made for every page, what was ruled out, the person's preferences as stated,
//            outcomes. Filtered by the action's scope and reach; nothing in it widens a change (the rules say so, and other pages' changes
//            made for those pages are listed as precedents, never as rules).
//   recall   older and wider history on request (recallText): the agent's recall tool, and memory/recall.
// The comment memory (memory.mjs) keeps its own record per thread (action comment); asRecord reads one in this shape.
import { params } from './models.mjs';
import { statedFor, promoted } from './prefs.mjs';
import { words } from './text.mjs';

// (outcome: what a change did, read on its version's visits: measures.mjs, outcomes.mjs)
export const ACTIONS = ['comment', 'changed-page', 'variants', 'new-page', 'block', 'design-system', 'intent', 'outcome', 'question'];
export const STATUSES = ['made', 'saved', 'discarded', 'taken-back', 'promoted'];
// the kinds of change (DESIGNER.md, The designer agent: designer.mjs KINDS, a new block last); a whole page made at once (a variant, a new
// page) is a page, the element its changes are in (their `in`)
export const CHANGE_KINDS = ['content', 'structure', 'design', 'behaviour', 'block', 'page'];
export const STEPS = ['run', 'review', 'save', 'discard', 'gate', 'show', 'chosen', 'declined', 'answered'];
const ON = /^(block|look|page|variant):[a-z0-9/][a-z0-9/:._-]{0,158}$/;

const clip = (s, n = 400) => String(s ?? '').slice(0, n);
const str = (s, n) => { const v = clip(s, n).trim(); return v || undefined; };
const obj = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
const list = (a, n, max = 6) => (Array.isArray(a) ? a : []).map((x) => words(x, n)).filter(Boolean).slice(0, max);
export const recordId = () => `r_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

// a change as recorded: what, its kind, its status (a fact), why, the node it is
export function changeOf(c) {
  if (!c || typeof c !== 'object' || !STATUSES.includes(c.status)) return null; const on = ON.test(c.on || '') && !c.on.includes('..') ? c.on : undefined;
  const what = str(c.what, 200); if (!what && !on) return null;
  const inn = ON.test(c.in || '') && !c.in.includes('..') ? c.in : undefined; const cites = (Array.isArray(c.cites) ? c.cites : []).filter((f) => /^f_[a-z0-9]{4,40}$/.test(f || '')).slice(0, 12);
  const o = c.outcome && typeof c.outcome === 'object' ? c.outcome : null; const sh = (v) => (v != null && Number.isFinite(+v) && +v >= 0 && +v <= 1 ? +v : undefined);
  const outcome = o && ['better', 'worse', 'same', 'baseline'].includes(o.verdict) ? obj({ probe: str(o.probe, 60), measure: str(o.measure, 200), before: sh(o.before), after: sh(o.after), sampled: Number.isFinite(+o.sampled) ? Math.round(+o.sampled) : undefined, verdict: o.verdict, sure: o.sure === true || undefined }) : undefined;
  return obj({ what: what || on, kind: CHANGE_KINDS.includes(c.kind) ? c.kind : undefined, status: c.status, why: str(c.why, 300), on, in: inn, block: /^[a-z0-9-]{1,60}$/.test(c.block || '') ? c.block : undefined,
    intent: /^i_[a-z0-9]{4,40}$/.test(c.intent || '') ? c.intent : undefined, cites: cites.length ? cites : undefined, choice: c.choice === true || undefined, outcome });
}
// one record, checked and trimmed to its shape, else { error }
export function recordOf(x) {
  if (!x || typeof x !== 'object') return { error: 'No record.' };
  if (!ACTIONS.includes(x.action) || x.action === 'comment') return { error: `A record is for one of: ${ACTIONS.filter((a) => a !== 'comment').join(', ')}.` };
  const s = x.scope && typeof x.scope === 'object' ? x.scope : {};
  const changes = (Array.isArray(x.changes) ? x.changes : []).map(changeOf).filter(Boolean).slice(0, 48);
  if (!changes.length && x.action !== 'intent' && x.action !== 'question') return { error: 'A record says what changed.' };
  return obj({ id: /^r_[a-z0-9]{6,40}$/.test(x.id || '') ? x.id : recordId(), at: str(x.at, 40) || new Date().toISOString(), by: str(x.by, 200),
    scope: obj({ site: str(s.site, 160), page: str(s.page, 300), path: str(s.path, 300), block: /^[a-z0-9-]{1,60}$/.test(s.block || '') ? s.block : undefined, from: str(s.from, 300) }),
    action: x.action, step: STEPS.includes(x.step) ? x.step : undefined, intent: /^i_[a-z0-9]{4,40}$/.test(x.intent || '') ? x.intent : undefined,
    findings: (Array.isArray(x.findings) ? x.findings : []).filter((f) => /^f_[a-z0-9]{4,40}$/.test(f || '')).slice(0, 30),
    changes, says: x.action === 'intent' || x.action === 'question' ? str(x.says, 600) : undefined,
    ...(x.action === 'intent' && x.why ? { why: str(x.why, 300) } : {}),
    ...(x.action === 'question' ? { key: /^[a-z0-9-]{1,40}$/.test(x.key || '') ? x.key : undefined, answer: x.answer && typeof x.answer === 'object' ? obj({ id: str(x.answer.id, 40), title: str(x.answer.title, 160), output: str(x.answer.output, 30) }) : undefined } : {}), ruledOut: list(x.ruledOut, 18), prefs: list(x.prefs, 14), open: words(x.open || '', 18) || undefined,
    // (where a save wrote a site's code: its branch, pull request and repository, so the person can find what they wrote there)
    ref: x.ref && typeof x.ref === 'object' ? obj({ set: str(x.ref.set, 60), thread: str(x.ref.thread, 80), branch: /^sl-[A-Za-z0-9._-]{1,120}$/.test(x.ref.branch || '') ? x.ref.branch : undefined,
      pr: /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(x.ref.pr || '') ? x.ref.pr : undefined, repo: /^[\w.-]+\/[\w.-]+$/.test(x.ref.repo || '') ? x.ref.repo : undefined }) : undefined, words: x.words === 'model' ? 'model' : undefined });
}

// a comment thread's record (memory.mjs remember) read as a record of this shape: its changes have no status here (the comment ledger
// reads each from the page as it is now)
export function asRecord(row) {
  const d = row?.data || row; if (!d) return null; if (d.action && d.action !== 'comment') return d; if (!d.threadId) return null;
  return { id: `r_${clip(d.threadId, 80)}`, at: d.at || row.at || '', action: 'comment', scope: obj({ page: row.page || d.page, block: d.block || row.block || undefined }), target: d.target,
    changes: (d.changes || []).map((c) => obj({ what: c.what, why: c.intent, on: c.proposal ? `proposal:${c.proposal}` : undefined })), ruledOut: d.ruledOut || [], prefs: d.prefs || [], open: d.open || '', ref: { thread: d.threadId } };
}

// a record as kept, or a comment's row ({ action, page, data }) or record ({ threadId, … }) read as one
const norm = (r) => (r?.data || r?.threadId ? asRecord(r) : r);

// Where each change stands now: its last record's status, with the words it was made with (what, why) and the reason its status changed
// (the gate's why, the creator's words on a discard). records: in any order; comment records are skipped (their status is the page's), and
// outcomes (they measure a change, they do not change its status).
export function fold(records) {
  const out = new Map();
  for (const r of [...(records || [])].filter((x) => x && x.action !== 'comment' && x.action !== 'outcome').sort((a, b) => String(a.at).localeCompare(String(b.at)))) {
    for (const c of r.changes || []) { const key = c.on || `${c.in || r.id}:${c.what}`; const was = out.get(key);
      const st = was || { on: c.on, in: c.in, what: c.what, kind: c.kind, block: c.block || r.scope?.block, why: c.why, intent: c.intent, cites: c.cites, made: r.at, action: r.action, page: r.scope?.page, path: r.scope?.path, ref: r.ref };
      // a run's words are the change's (a later run that makes it again rewrites them); any other step's why is the reason for its status
      if (was && r.step === 'run' && c.what) { st.what = c.what; if (c.why) st.why = c.why; }
      st.status = c.status; st.at = r.at; st.reason = r.step === 'run' ? undefined : c.why; if (!st.block && c.block) st.block = c.block;
      out.set(key, st); } }
  // a change inside a page (a variant's words, its sections) stands where its page stands once the page has moved on (saved, discarded)
  const nodes = new Map([...out.values()].filter((c) => c.on).map((c) => [c.on, c]));
  for (const c of out.values()) { const box = c.in && nodes.get(c.in); if (box && box.status !== 'made' && String(box.at) >= String(c.at)) Object.assign(c, { status: box.status, at: box.at, reason: box.reason }); }
  return [...out.values()];
}
export const lastStatus = (records, on) => fold((records || []).filter((r) => (r.changes || []).some((c) => c.on === on))).find((c) => c.on === on)?.status || null;

// ---------- the words: a small model call, after the action ----------
const SYSTEM = `You keep a design tool's memory of what one action did on a website: what a creator asked for, and what Stardust (a design agent) made for it. Write it down in plain words a designer would use.

Answer with JSON only:
{"changes":[{"n":<the change's number>,"what":"at most 15 words: what was made, where, what it does","why":"at most 12 words: why, in the creator's terms or the change's intent, or empty"}],
 "ruledOut":["at most 15 words each: something the creator said not to do or rejected, with their reason if given"],
 "prefs":["at most 12 words each: a preference the creator stated that would hold beyond this request"],
 "open":"at most 15 words: what the creator still wants and has not got, or empty"}

Rules: one entry in changes per change listed, by its number. Only the creator's own words make ruledOut and prefs; never infer a preference from what was made, kept, saved or discarded. Keep their scope exactly: a rule they gave for phones stays a rule for phones, one about this page stays about this page. What they say in this request is kept for what the request was about: when their own words say it holds wider (on every page, across the site, everywhere), keep those words in the entry; never add such words yourself. Say a thing once: not as a preference and again as something ruled out. Empty lists when there is nothing.`;

// The words of a record: the creator's request and the changes as the action made them (facts) in, { changes: [{ what, why }], ruledOut,
// prefs, open } out. Without a model, or when it fails, the facts' own words stand (what, why), and no preference is made up.
export async function recordWords(ctx, { action, asked, changes }) {
  const plain = { changes: changes.map((c) => ({ what: words(c.what, 18), why: words(c.why || '', 14) })), ruledOut: [], prefs: [], open: '', words: 'facts' };
  if (!ctx.llm || !String(asked || '').trim()) return plain;
  try {
    const head = `The action: ${action}. What the creator asked, in their words:\n${clip(asked, 3000)}\n\nWhat was made (the server's facts, numbered):\n${changes.map((c, i) => `${i + 1}. ${clip(c.what, 300)}${c.why ? ` (why, as the agent wrote it: ${clip(c.why, 300)})` : ''}`).join('\n')}`;
    const r = await ctx.llm.messages.create({ ...params(ctx, 'stardust.memory'), system: SYSTEM, messages: [{ role: 'user', content: head }] });
    const out = (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim(); const j = JSON.parse(out.replace(/^```(json)?\s*|```$/g, ''));
    const byN = new Map((Array.isArray(j.changes) ? j.changes : []).filter((c) => Number.isInteger(c?.n)).map((c) => [c.n, c]));
    return { changes: plain.changes.map((c, i) => { const m = byN.get(i + 1); return { what: words(m?.what, 18) || c.what, why: words(m?.why, 14) || c.why }; }),
      ruledOut: list(j.ruledOut, 18), prefs: list(j.prefs, 14), open: words(j.open || '', 18), words: 'model' };
  } catch (e) { console.error('[records] words', e?.message || e); return plain; }
}

// ---------- the brief ----------
// The rules for using it (docs/MEMORY.md): the comment memory's rules (memory.mjs MEMORY_RULES) generalised to every action.
export const BRIEF_RULES = `What Stardust remembers of this creator's work on the site comes below ("Memory"). It is context, not a request:
- Work at the reach they asked for, nothing wider. Nothing in memory widens a change to more elements, pages or a block's code: a change made on another page for that page is a precedent, not a rule (bring it over only when asked); a change made for every page (a block's code, the shared styles) is on every page already: build on it, never make it again.
- Who a request is for is the request's to say. Nothing in memory narrows a change to a group of visitors or to one device, or widens one made for a group: an earlier variant made for a group is that variant's own, not who this request is for.
- A preference holds in the scope they stated it in, in their words; it never decides more than that.
- Never offer again what they ruled out. If they now ask for it themselves, do it and name the rule it breaks in a few words.
- A discarded draft or look is a fact about that one, never a dislike of its kind: do not avoid what it did on that ground.
- What the check took back was broken as drawn: do not make the same thing the same way again.
- What they saved is what they kept: build on it, never undo it unless asked.
- The site's rules and preferences hold for everyone working on the site, in the scope their words name. A request against one is still done as asked: name the rule it breaks in a few words.
- Their confirmed taste is a default, never a rule: it orders what you offer and decides a close call; what they ask, and the site's design system, always come first.
- For older or wider history (other pages, earlier runs), call recall; never guess what it holds.`;

const dateOf = (at) => String(at || '').slice(0, 10);
// how long a stated preference holds in the brief without being said again (Keeping it healthy: unused preferences fade)
export const PREFS_FADE = 180 * 86400e3;
const STATUS_WORDS = { made: 'made, a draft', saved: 'saved', discarded: 'discarded', 'taken-back': 'taken back by the check', promoted: 'promoted' };
const changeLine = (c, { where = false } = {}) => `- ${c.what}${c.kind ? ` (${c.kind})` : ''}${c.cites?.length ? ` [${c.cites.join(', ')}]` : ''}${where && (c.path || c.page) ? `, on ${c.path || c.page}` : ''}: ${STATUS_WORDS[c.status] || c.status}${c.reason ? ` (${c.reason})` : ''}${c.why ? `; why: ${c.why}` : ''}${c.at ? ` [${dateOf(c.at)}]` : ''}`;
const ACTION_WORDS = { outcome: 'an outcome measured on its visits', variants: 'variants', 'new-page': 'a new page', block: 'the block\'s board', 'changed-page': 'a changed page', 'design-system': 'the design system' };

// The brief for one action, as text (empty when nothing is remembered). scope: { reach: 'element' | 'page' | 'block', page (its id), path,
// blocks: the blocks the action touches (a page's, or the board's one), newPage (the action makes a page at path) }; records: this person's on
// the site (any action, comments too); since: only what changed after it (a review of a run); ledger: the page's comments as the comment
// memory reads them (pages other than a comment's own action); siteChanges: what was made for every page (memory.mjs siteChangesText);
// outcomes: findings of kind outcome on the page or its blocks; siteRules: the site's rules and preferences as lines (sitememory.mjs siteBrief:
// agreed by people with GitHub access to the site, for everyone), siteFacts: what those people saved, ruled out and decided that bears on this
// action, as lines; taste: none yet (M8). A preference of the person's that the site has too is said once, as the site's.
export function briefText({ scope = {}, records = [], since = null, ledger = '', siteChanges = '', outcomes = [], siteRules = [], siteFacts = [], taste = [], max = 12, rules = true } = {}) {
  const all = (records || []).map(norm).filter(Boolean); const blocks = new Set(scope.blocks || []);
  const acts = all.filter((r) => r.action !== 'comment'); const states = fold(acts); const here = (c) => c.page === scope.page && (!scope.newPage || c.path === scope.path || c.action === 'new-page');
  const parts = []; const plain = (x) => String(x || '').toLowerCase().replace(/[.!\s]+$/, '').trim();
  if (siteRules.length) parts.push(`The site's rules and preferences (agreed for everyone working on the site by people with access to it; each holds in the scope its words name):\n${siteRules.join('\n')}`);
  if (siteFacts.length && !since) parts.push(`What others with access to the site saved, ruled out and decided here (the site's, for everyone; precedents, not rules):\n${siteFacts.join('\n')}`);
  // this page's work, where it stands now (a new page: the new pages made before on the site)
  let mine = scope.newPage ? states.filter((c) => c.action === 'new-page') : scope.reach === 'block' ? [] : states.filter((c) => c.page === scope.page && c.action !== 'new-page'); // (a new page started here is its own page's)
  if (since) mine = mine.filter((c) => String(c.at) > String(since) && c.status !== 'made');
  // (a page's own changes, a variant's words and sections, under it)
  const inside = (c) => (c.on ? mine.filter((x) => x.in === c.on).slice(0, 4).map((x) => `  · ${x.kind ? `${x.kind}: ` : ''}${x.what}${x.choice ? ' (a design choice)' : ''}${x.cites?.length ? ` [${x.cites.join(', ')}]` : ''}`) : []);
  const top = mine.filter((c) => !c.in || !mine.some((x) => x.on === c.in));
  if (top.length) parts.push(`${since ? 'Since this work was made' : scope.newPage ? 'New pages made before on this site' : 'Earlier work on this page (variants, new pages, the board)'}, where each stands now:\n${top.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, max).flatMap((c) => [changeLine(c, { where: !!scope.newPage }), ...(since ? [] : inside(c))]).join('\n')}`);
  if (ledger && !since) parts.push(ledger);
  // the blocks' history across the site: on the board (block reach) it is the block's own; elsewhere, precedents
  if (blocks.size && !since) {
    const hist = states.filter((c) => blocks.has(c.block) && (scope.reach === 'block' || !here(c))).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, max);
    const said = all.filter((r) => r.action === 'comment' && blocks.has(r.scope?.block) && r.scope?.page !== scope.page).flatMap((r) => (r.changes || []).map((c) => `- ${c.what}${r.target ? ` (a comment on ${r.target}` : ' (a comment'}, on another page)${c.why ? `; why: ${c.why}` : ''}`)).slice(0, 6);
    if (hist.length || said.length) parts.push(`${scope.reach === 'block' ? `The ${[...blocks].join(', ')} block's history across the site` : `The blocks of this page (${[...blocks].join(', ')}) as worked on elsewhere on the site: precedents made for those pages, not rules`}:\n${[...hist.map((c) => changeLine(c, { where: true })), ...said].join('\n')}`);
  }
  if (siteChanges && !since) parts.push(siteChanges);
  // what was ruled out: on this page, and on these blocks anywhere
  // what they ruled out and what they prefer, each at the scope it was said in (prefs.mjs): a block's words wherever that block is worked
  // on, a page's on that page, the whole site's only when their own words said so; the same thing said again is told once
  const fresh = (r) => !r.at || Date.now() - (Date.parse(r.at) || 0) < PREFS_FADE;
  const ruled = statedFor(all, scope, { kind: 'ruled-out', max: 10 });
  if (ruled.length && !since) parts.push(`What they ruled out (each where it was said):\n${ruled.map((x) => `- ${x.line}`).join('\n')}`);
  const onSite = new Set(siteRules.map((x) => plain(x.replace(/^- (Ruled out: )?/, '').replace(/ \(a rule of the design system[^)]*\)$/, ''))));
  // (a preference unused for long fades: one stated more than PREFS_FADE ago is left out; its record stays as history)
  const prefs = statedFor(all.filter(fresh), scope, { kind: 'preference', max: 12 }).filter((x) => !onSite.has(plain(x.says)) && !onSite.has(plain(promoted(x.says, x.scope))));
  if (prefs.length && !since) parts.push(`Preferences they stated that hold here (each where it was said; none holds wider than that):\n${prefs.map((x) => `- ${x.line}`).join('\n')}`);
  const declined = all.filter((r) => r.action === 'intent' && r.step === 'declined' && r.says).slice(0, 6);
  if (declined.length && !since) parts.push(`Intents they declined (not to be proposed again):\n${declined.map((r) => `- ${r.says}${r.why ? ` (why: ${r.why})` : ''}`).join('\n')}`);
  // (a question of act or ask has its key; one asked of Stardust, answered in a card, is no choice)
  const answered = all.filter((r) => r.action === 'question' && r.key && r.answer?.title).slice(0, 5);
  if (answered.length && !since) parts.push(`Questions they answered (not asked again):\n${answered.map((r) => `- ${r.says} They chose: ${r.answer.title}.`).join('\n')}`);
  if (taste.length) parts.push(`Their confirmed taste, on every site (defaults, never rules):\n${taste.map((x) => (x.startsWith('- ') ? x : `- ${x}`)).join('\n')}`);
  if (outcomes.length) parts.push(`Outcomes measured:\n${outcomes.slice(0, 5).map((f) => `- ${clip(f.says, 300)}${f.about?.change ? ` The change: ${clip(f.about.change, 200)}.` : ''}`).join('\n')}`);
  return !parts.length ? '' : rules ? `${BRIEF_RULES}\n\nMemory:\n\n${parts.join('\n\n')}` : parts.join('\n\n');
}

// ---------- recall ----------
const terms = (s) => [...new Set(String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2))];
const textOf = (r) => [r.target, r.says, r.why, r.scope?.page, r.scope?.path, r.scope?.block, ...(r.changes || []).flatMap((c) => [c.what, c.why, c.block, c.on]), ...(r.ruledOut || []), ...(r.prefs || []), r.open].filter(Boolean).join(' ').toLowerCase();
// Older and wider history for the agent (its recall tool) and memory/recall: this person's records on the site, filtered by page and block
// when given, ranked by the words asked about, newest first among equals; each with what happened and where it stands now.
// recallLines: each record that matches with its own words ([{ record, text }]), for a caller that names them one by one (answer.mjs)
export function recallLines(records, { about = '', page = '', block = '', max = 15 } = {}) {
  const all = (records || []).map(norm).filter(Boolean); const w = terms(about); const now = new Map(fold(all).filter((c) => c.on).map((c) => [c.on, c]));
  const p = String(page || '').trim(); const b = String(block || '').trim().toLowerCase();
  const hits = all.filter((r) => (!p || r.scope?.page === p || r.scope?.path === p || r.scope?.from === p) && (!b || r.scope?.block === b || (r.changes || []).some((c) => c.block === b)))
    .map((r) => ({ r, score: w.length ? w.filter((x) => textOf(r).includes(x)).length : 1 })).filter((x) => x.score > 0)
    .sort((a, b2) => b2.score - a.score || String(b2.r.at).localeCompare(String(a.r.at))).slice(0, max);
  const line = ({ r }) => { const where = r.scope?.path || r.scope?.page || ''; const head = r.action === 'comment' ? `a comment${r.target ? ` on ${r.target}` : ''}` : r.action === 'intent' ? `an intent ${r.step || 'chosen'}: "${clip(r.says, 200)}"${r.why ? ` (why: ${clip(r.why, 160)})` : ''}` : r.action === 'question' ? (r.key ? `a question: "${clip(r.says, 200)}", they chose "${clip(r.answer?.title, 120)}"` : `asked: "${clip(r.says, 200)}", answered: "${clip(r.answer?.title, 160)}"`) : `${ACTION_WORDS[r.action] || r.action}${r.step && r.step !== 'run' ? ` (${r.step})` : ''}`;
    const ch = (r.changes || []).slice(0, 6).map((c) => { const st = c.on && now.get(c.on); return `  · ${c.what}${c.status ? `: ${STATUS_WORDS[c.status] || c.status}${c.why && c.status !== 'made' ? ` (${c.why})` : ''}` : ''}${st && st.status !== c.status ? `; now ${STATUS_WORDS[st.status] || st.status}` : ''}${c.status === 'made' && c.why ? `; why: ${c.why}` : r.action === 'comment' && c.why ? `; why: ${c.why}` : ''}`; });
    return [`- ${dateOf(r.at)}, ${head}${where ? `, ${where}` : ''}${r.scope?.block ? ` (block ${r.scope.block})` : ''}`, ...ch, ...(r.ruledOut || []).map((x) => `  · ruled out: ${x}`), ...(r.prefs || []).map((x) => `  · preference: ${x}`), ...(r.open ? [`  · still wants: ${r.open}`] : [])].join('\n'); };
  return hits.map((x) => ({ record: x.r, text: line(x) }));
}
export function recallText(records, { about = '', page = '', block = '', max = 15 } = {}) {
  const hits = recallLines(records, { about, page, block, max }); const p = String(page || '').trim(); const b = String(block || '').trim().toLowerCase();
  if (!hits.length) return { text: `Nothing remembered${about ? ` about "${clip(about, 80)}"` : ''}${p ? ` on ${p}` : ''}${b ? ` for the ${b} block` : ''}.`, records: [] };
  return { text: `What is remembered (newest first among equals; precedents, never rules that widen a change):\n${hits.map((x) => x.text).join('\n')}`, records: hits.map((x) => x.record) };
}

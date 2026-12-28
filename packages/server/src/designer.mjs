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
// The designer agent (docs/DESIGNER.md: "The designer agent", "The brief", "Reach"): what a run is told, in a designer's order, and the plan
// it answers with.
//   brief   designBrief: the intent first, then the findings it rests on (cut by strength and share: about a dozen ticked, each with its id to
//           cite; the rest listed as left out), the content given (kept as given), the constraints, the memory that applies (records.mjs), the
//           output and its reach (nothing beyond it changes).
//   plan    planOf: before anything is made, every variant (one competing intent, or one competing way to meet the stated one) with its
//           changes, each of a kind (content, structure, design, behaviour, a new block: the order a designer reaches for them), the intent
//           it answers and the findings it cites by id; a change that answers none is a design choice and says so. Checked here: a cited id
//           that is not among the run's findings is dropped and said; a new block says why no block of the site can carry it.
//   remedies  the usual remedies for friction findings (decided 4): a catalogue by default; a site's instruction skill replaces or extends it.
//   who     whoOf, requestName: who a request is for and what its output is called, read from the request in code (docs/AGENT.md, "Who a
//           request is for"): never from the findings, the memory or the agent.
import { cutFindings, withoutIds, MEASURES } from './findings.mjs';

export const KINDS = ['content', 'structure', 'design', 'behaviour', 'block'];
export const KIND_WORDS = { content: 'content', structure: 'structure', design: 'design', behaviour: 'behaviour', block: 'a new block' };
const clip = (s, n = 400) => String(s ?? '').slice(0, n);
const slugOf = (s, n = 40) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, n);
const pct = (x) => Math.round(x * 100);
const FID = /^f_[a-z0-9]{4,40}$/;

// ---------- the agent's rules, shared by every output ----------
export const DESIGNER_RULES = `How you work, as a designer does:
- Start from the intent and its findings (in the request, each finding with its id). Every change answers an intent and cites the findings behind it by their ids; a change that answers none is a design choice, and says so. Never cite a finding that is not in the request, never invent one.
- Reach for the kinds of change in this order, and only as far as the intent needs: content (words, pictures, items from the site), structure (sections kept, moved, cut, copied from another page), design (a look of one of the site's blocks), behaviour (a look's script), and a new block where no block of the site, even with a new look, gives the part the form it needs (say why).
- The reach is the one the creator asked for: nothing you make changes more than that (no other page, no block's code for every page, no design system), and you never propose a wider one.`;

// ---------- friction's remedies (decided 4) ----------
export const FRICTION_REMEDIES = `Usual remedies for friction findings (guidance, not rules: you decide, and cite the finding):
- Clicks that go nowhere on a block's parts that are not links, while its link is clicked less: the whole card or tile links to its destination (behaviour: a look whose script makes the card one link; or design: a stretched link in the look's CSS).
- Clicks on a picture or a heading that is not a link: make that part the link (content: the link put on it in the section; or behaviour).
- Repeated clicks on one element: make it do what it seems to promise, or make it look like what it is (design or behaviour).
- A part seen and never clicked, where the page's goal is: move it, or make it the first screen's ask (structure, content).
- Small targets on phones with low click-through: a bigger target within thumb reach (design: a look for phones).
- Consent dialogs and the site's chrome are not the page's friction: never design for them.`;
// a site's instruction skill (skills.mjs, slot instructions): its remedies replace the catalogue, or extend it
export function remediesText(skills) {
  const sk = (Array.isArray(skills) ? skills : []).find((x) => x?.slot === 'instructions' && typeof x.text === 'string' && x.text.trim()); if (!sk) return FRICTION_REMEDIES;
  const own = `The site's own remedies (${clip(sk.label || sk.id, 80)}; guidance, not rules):\n${clip(sk.text, 6000).trim()}`;
  return sk.mode === 'replace' ? own : `${FRICTION_REMEDIES}\n\n${own}`;
}

// ---------- the brief ----------
// one finding as the agent reads it, with its id to cite
export function findingLine(f) {
  const who = f.who?.label ? `; ${f.who.label}${f.who.share != null ? `, ${pct(f.who.share)}%` : ''}` : '';
  const flow = f.kind === 'flow' ? ` ${(f.numbers || []).slice(0, 10).map((n) => `${n.from} → ${n.to} ${n.value != null ? `${pct(n.value)}%` : ''}`.trim()).join('; ')}` : '';
  const clicks = f.kind === 'audience' ? (f.numbers || []).filter((n) => n.name === 'top click' && n.label).slice(0, 3).map((n) => `${n.label}${n.value != null ? ` ${pct(n.value)}%` : ''}`) : [];
  return `- ${f.id} (${f.kind}, ${f.strength}${who}): ${clip(f.says, 400)}${flow}${clicks.length ? `; top clicks: ${clicks.join(', ')}` : ''}${f.quote ? ` ${clip(f.quote, 200)}` : ''}${f.where?.block ? ` [block ${f.where.block}]` : ''}`;
}
// the findings a run starts from (decided 6): the creator's picks always ticked, then the strongest and largest, about a dozen; the rest left
// out, listed (a creator ticks one back in with tick: [ids])
export function cutForBrief(findings, { picked = [], tick = [], only = null, max = 12 } = {}) {
  const want = new Set([...picked, ...tick]); const all = findings || [];
  // the creator's own ticks (the define stage's findings screen): exactly those, the rest left out
  if (Array.isArray(only)) { const on = new Set([...only, ...picked]); return { ticked: all.filter((f) => on.has(f.id)), left: all.filter((f) => !on.has(f.id)) }; }
  const forced = all.filter((f) => want.has(f.id));
  const { ticked, left } = cutFindings(all.filter((f) => !want.has(f.id)), { max: Math.max(0, max - forced.length) });
  return { ticked: [...forced, ...ticked], left };
}
// The brief, in a designer's order (DESIGNER.md, The brief). intent: { id, says, source }; findings: all the run's; content: what the creator
// gave as material (their words and files' text, kept as given); constraints: what must or must not change; memory: the memory brief
// (records.mjs briefText); output: { what, reach } in words. Returns { text, ticked, left }.
export function designBrief({ intent = null, findings = [], picked = [], tick = [], only = null, content = '', files = 0, constraints = '', memory = '', output = null, max = 12 } = {}) {
  const { ticked, left } = cutForBrief(findings, { picked, tick, only, max }); const parts = [];
  parts.push(`The intent${intent?.id ? ` (${intent.id}${intent.source === 'stated' ? ', stated by the creator' : intent.source === 'proposed' ? ', chosen by the creator from what the findings show' : ''})` : ''}:\n${clip(intent?.says, 3000) || '(none stated: say the intent each variant answers)'}`);
  parts.push(ticked.length ? `The findings it rests on, each with its id to cite (${ticked.length} of ${findings.length}: the strongest and largest${picked.length ? ', and the ones the creator picked' : ''}):\n${ticked.map(findingLine).join('\n')}`
    : 'The findings it rests on: none (there is no usage data or evidence for this page): the changes rest on what the creator gave, and say what they assume.');
  if (left.length) parts.push(`Left out (weaker or smaller; not to be cited unless the intent needs one, then say so): ${left.length}\n${left.slice(0, 20).map((f) => `- ${f.id}: ${clip(f.says, 120)}`).join('\n')}${left.length > 20 ? `\n- and ${left.length - 20} more` : ''}`);
  if (String(content || '').trim() || files) parts.push(`Content and context the creator gave (keep it as given; cite it as given, never extend it with invented figures)${files ? `, in their words and in the ${files} file${files === 1 ? '' : 's'} attached below` : ''}:\n${clip(content, 8000).trim() || '(only the files)'}`);
  if (String(constraints || '').trim()) parts.push(`Constraints (what must or must not change):\n${clip(constraints, 3000).trim()}`);
  if (memory) parts.push(memory);
  if (output) parts.push(`The output: ${output.what}\nIts reach: ${output.reach}. Nothing you make changes more than that.`);
  return { text: parts.join('\n\n'), ticked, left };
}

// ---------- who a request is for, and its name ----------
// Who a request is for is the request's to say (docs/AGENT.md, "Who a request is for"): its own words, the intent the creator chose, or the
// audience act or ask's routing gives it. Nothing else decides it: a group the findings name is evidence for a change, not who the change
// is for; an earlier run's audience is that run's (memory never narrows or widens a change on its own); the agent names no group on its own.
//   whoOf(says, { groups, audience })  → { group?, device? }
//     group   the audience given (the routing's, a chosen intent's), else a group the words name: one of the known groups (the usage
//             data's, the findings') when every word that tells it apart is in the request, or "for <some visitors …>" as written
//     device  the words (or the group) name a kind of device: a change for one device is then the request's own
// No group: the request is for every visitor.
const WHO_STOP = new Set(['visitor', 'people', 'user', 'from', 'the', 'of', 'on', 'a', 'an', 'who', 'with', 'and', 'to', 'in', 'for', 'coming', 'come', 'mostly', 'their', 'our', 'at', 'via', 'by', 'are', 'is', 'that', 'this', 'page']);
const wordsIn = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/).filter(Boolean).map((w) => w.replace(/(?<=[a-z]{3})s$/, ''));
const GROUP = /\bfor\s+((?:(?!for\b)[\w'’-]+\s+){0,5}?(?:visitors|customers|members|users|people|buyers|shoppers|readers|subscribers|prospects|clients|advisers|advisors|investors|shippers|patients|students|developers)\b(?:\s+(?:from|on|in|who|with|coming|using|at)\s+[^.,;:!?\n]{1,60})?)/i;
const DEVICE = /\b(phones?|mobiles?|smartphones?|tablets?|desktops?|laptops?|(?:small|narrow|wide|large) screens?)\b/i;
export function whoOf(says, { groups = [], audience = '' } = {}) {
  const text = clip(says, 4000); const have = new Set(wordsIn(text)); const given = clip(audience, 160).replace(/\s+/g, ' ').trim();
  const known = (Array.isArray(groups) ? groups : []).map((g) => clip(g, 160).replace(/\s+/g, ' ').trim()).filter(Boolean)
    .find((g) => { const key = wordsIn(g).filter((w) => !WHO_STOP.has(w)); return key.length > 0 && key.every((w) => have.has(w)); });
  const group = given || known || clip((GROUP.exec(text)?.[1] || '').replace(/\s+/g, ' ').trim(), 160);
  return { ...(group ? { group } : {}), ...(DEVICE.test(text) || DEVICE.test(group) ? { device: true } : {}) };
}
// The name of what a request makes when it makes one thing (a changed page): the request's own words, its first line without its last
// full stop, cut at a word when long. Never a name the agent, the findings or the memory give.
export function requestName(says, max = 80) { const line = String(says || '').split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).find(Boolean) || '';
  const s = line.replace(/[.!?:;,\s]+$/, ''); if (s.length <= max) return s; const cut = s.slice(0, max - 1); const at = cut.lastIndexOf(' ');
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[.,;:\s]+$/, '')}…`; }

// The title Stardust gave it in its plan, for the new interface (decided on 25 December 2026): what a changed page is shown by. One that names a group
// of visitors or a device the request does not name is not taken ('': the request's words then)
export function titleOf(title, says, { groups = [], audience = '' } = {}) { const t = requestName(title); if (!t) return ''; const has = whoOf(t, { groups }); const asked = whoOf(says, { groups, audience });
  const people = /\b(visitors|shoppers|customers|users|audiences?|members|buyers)\b/i; return (has.group && !asked.group) || (has.device && !asked.device) || (people.test(t) && !asked.group && !people.test(String(says || ''))) ? '' : t; }

// ---------- the plan ----------
const MOMENT = (c) => (c.kind === 'block' ? { section: c.section, kind: 'block', block: '', name: c.name, what: c.what, why: c.why || '' }
  : (c.kind === 'design' || c.kind === 'behaviour') && c.name && c.block ? { section: c.section, kind: 'look', block: c.block, name: c.name, what: c.what, why: c.why || '' } : null);
// a change as planned: its kind (an older "look" is design), what it does, where (a section, a block, the look's class or new block's name),
// the findings it cites (the run's only), and whether it is a design choice (answering no intent)
function changeOf(c, known, said, plain) {
  if (!c || typeof c !== 'object') return null; const kind = KINDS.includes(c.kind) ? c.kind : c.kind === 'look' ? 'design' : c.kind === 'new block' ? 'block' : null;
  const what = clip(plain(c.what || ''), 300).trim(); if (!kind || !what) { if (c.what || c.kind) said.push(`a change needs a kind (${KINDS.join(', ')}) and what it does: "${clip(c.what || c.kind, 60)}" left out`); return null; }
  const cites = [...new Set((Array.isArray(c.cites) ? c.cites : []).map(String))]; const bad = cites.filter((x) => !known.has(x)); if (bad.length) said.push(`${bad.join(', ')} ${bad.length === 1 ? 'is' : 'are'} not among the findings: not cited`);
  return { kind, what, ...(Number.isInteger(c.section) ? { section: c.section } : {}), ...(c.block ? { block: slugOf(c.block, 60) } : {}), ...(c.name ? { name: slugOf(c.name) } : {}),
    // (with no findings at all, a change rests on nothing measured: it is a design choice, and says so)
    cites: cites.filter((x) => known.has(x) && FID.test(x)).slice(0, 12), ...(c.choice === true || !known.size ? { choice: true } : {}), ...(c.why ? { why: clip(plain(c.why), 300) } : {}) };
}
// The plan of a variants run (the plan tool): { items, said } or { error }. findings: the run's (their ids are what may be cited); n: how many
// the creator asked for. Each item keeps what the board and the card read today (slug, title, for, what, moments) and adds its intent, the
// findings it cites and its changes in a designer's order.
export function planOf(args, { findings = [], n = null } = {}) {
  let list; try { list = typeof args?.variants === 'string' ? JSON.parse(args.variants || '[]') : args?.variants; } catch { return { error: 'The plan is not a JSON array: nothing was shown.' }; }
  if (!Array.isArray(list)) return { error: 'The plan is not a JSON array: nothing was shown.' };
  const known = new Set((findings || []).map((f) => f.id)); const said = []; const plain = (x) => withoutIds(x, findings); // (its words: no id in them)
  const items = list.slice(0, 6).map((v) => { const slug = slugOf(v?.slug); const mine = [];
    const changes = (Array.isArray(v?.changes) ? v.changes : []).slice(0, 12).map((c) => changeOf(c, known, mine, plain)).filter(Boolean)
      .map((c, i) => ({ c, i })).sort((a, b) => KINDS.indexOf(a.c.kind) - KINDS.indexOf(b.c.kind) || a.i - b.i).map((x) => x.c);
    const cites = [...new Set([...(Array.isArray(v?.cites) ? v.cites : []).map(String).filter((x) => known.has(x)), ...changes.flatMap((c) => c.cites)])].slice(0, 20);
    const bad = (Array.isArray(v?.cites) ? v.cites : []).map(String).filter((x) => !known.has(x)); if (bad.length) mine.push(`${bad.join(', ')} ${bad.length === 1 ? 'is' : 'are'} not among the findings: not cited`);
    if (!changes.length) mine.push('no change planned: say what changes, each with its kind');
    for (const c of changes) { if (c.kind === 'block' && !c.why) mine.push(`the new block ${c.name || ''} says why no block of the site can carry it`.replace('  ', ' '));
      if (known.size && !c.cites.length && !c.choice) mine.push(`"${clip(c.what, 50)}" cites no finding: cite the ones behind it, or mark it a design choice (choice: true)`); }
    const intent = clip(plain(v?.intent || v?.what || ''), 600).trim();
    // the goal its intent is judged by, when the plan gives one (a measure of measures.mjs, where); else the measures take one from its findings
    const g = v?.goal && typeof v.goal === 'object' ? v.goal : null; const gk = typeof g?.measure === 'string' ? g.measure : g?.measure?.kind;
    const goal = g && MEASURES.includes(gk) ? { measure: { kind: gk, locate: { ...(g.block || g.measure?.locate?.block ? { block: slugOf(g.block || g.measure.locate.block, 60) } : {}) }, ...(g.target ? { target: clip(g.target, 200) } : {}) }, ...(['up', 'down'].includes(g.aim) ? { aim: g.aim } : {}) } : null;
    if (g && !goal) mine.push(`its goal's measure is one of ${MEASURES.join(', ')}`);
    if (mine.length && slug) said.push(`${slug}: ${[...new Set(mine)].join('; ')}`);
    return { slug, title: clip(plain(v?.title), 80), for: clip(plain(v?.for), 160), intent, what: clip(plain(v?.what) || intent, 300), cites, ...(goal ? { goal } : {}), changes, moments: changes.map(MOMENT).filter(Boolean).slice(0, 3) }; })
    .filter((v) => /^[a-z]/.test(v.slug));
  if (!items.length) return { error: 'The plan names no variant: nothing was shown.' };
  if (items.some((v) => !v.intent)) said.push(`${items.filter((v) => !v.intent).map((v) => v.slug).join(', ')}: say the intent each answers`);
  if (n && items.length !== n) said.push(`the creator asked for ${n}, the plan has ${items.length}`);
  return { items, said: [...said, ...(known.size && items.every((v) => !v.cites.length) ? ['no variant cites a finding: the findings are in the request, each with its id'] : [])] };
}
// Several variants asked for as pages of their own, and two of them planned as one page: the same parts in the same order, or the same opening; or
// one that is the page as it is but for its first part. Said in words for the agent to plan again, once (the host asks once); '' when they
// differ. parts: the plan's own list of each variant's sections; total: how many sections the page has
const partKey = (p) => (Number.isInteger(p?.from) ? `the page's section ${p.from}` : p?.page ? `${p.page} ${p.section}` : p?.block ? `the block ${slugOf(p.block, 60)}` : '');
export function sameSkeleton(args, { total = 0 } = {}) { let list; try { list = typeof args?.variants === 'string' ? JSON.parse(args.variants) : args?.variants; } catch { return ''; } if (!Array.isArray(list) || String(args?.only || '').trim()) return '';
  const vs = list.slice(0, 6).map((v) => ({ slug: slugOf(v?.slug), parts: (Array.isArray(v?.parts) ? v.parts : []).map((p) => ({ k: partKey(p), look: slugOf(p?.look, 60) })).filter((p) => p.k) })).filter((v) => v.slug && v.parts.length); const out = [];
  for (const [i, a] of vs.entries()) for (const b of vs.slice(i + 1)) {
    if (a.parts.map((p) => p.k).join('|') === b.parts.map((p) => p.k).join('|')) out.push(`${a.slug} and ${b.slug} have the same parts in the same order`);
    else if (a.parts[0].k === b.parts[0].k && a.parts[0].look === b.parts[0].look) out.push(`${a.slug} and ${b.slug} open the same way (${a.parts[0].k}${a.parts[0].look ? `, look ${a.parts[0].look}` : ''})`); }
  if (vs.length > 1 && total > 2) for (const v of vs) { const own = v.parts.filter((p) => /^the page's/.test(p.k)).map((p) => Number(p.k.split(' ').at(-1))); const rest = Array.from({ length: total }, (_, i) => i).filter((i) => i > 0);
    if (rest.every((n) => own.includes(n)) && own.filter((n) => n > 0).every((n, i) => n === rest[i]) && v.parts.length <= total + 1 && !v.parts.slice(1).some((p) => p.look)) out.push(`${v.slug} is the page as it is, but for its opening`); }
  return [...new Set(out)].join('; '); }
// a plan's change in words, for the creator and the run's log
export const changeText = (c) => `${KIND_WORDS[c.kind] || c.kind}: ${c.what}${c.choice ? ' (a design choice)' : ''}${c.cites?.length ? ` [${c.cites.join(', ')}]` : ''}`;

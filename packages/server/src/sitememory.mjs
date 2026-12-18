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
// The site's memory (docs/MEMORY.md, "The site's memory"): what is agreed for a site, read by every action of everyone working on it, and
// changed only by people with GitHub access to the site's repository. A person without it shapes only their own memory.
//   access   whether a person can push to the site's repository: this server asks GitHub itself, with the GitHub token the extension's
//            background sends on one call (memory/site/access), and keeps the answer (yes or no, and when) for the person; the token is
//            used for that call only, never kept. The page's or a client's word for it is never taken.
//   items    the site's rules and preferences (kind preference, ruled-out, rule), each in the words it was agreed in: promoted from a
//            person's own memory by them, edited or removed by anyone with access. A rule agreed for the site goes into the site's
//            design/DESIGN.md (a branch and a pull request, site-write.mjs writeRules); its item says where it waits until merged.
//   shared   the records a person writes while they have access (what was saved, ruled out, chosen and declined, measured) are the site's
//            too: everyone working on the site reads them (sharedView: never a draft, a preference or what they still want).
// A site's memory is kept per repository for an Edge Delivery page (every branch and host of it), else per the page's site (optel.mjs).
import { edsOf } from './eds-url.mjs';
import { siteOf } from './optel.mjs';
import { statedOf, scopeWords, promoted } from './prefs.mjs';
export { promoted };

export const ITEM_KINDS = ['preference', 'ruled-out', 'rule'];
// how long the answer GitHub gave holds for changing the site's memory and sharing records; a token sent again sooner is not asked about
// again when the answer was yes (a no is asked about again every time, so access given meanwhile counts at once)
export const ACCESS_FRESH = 12 * 3600e3; export const ACCESS_RECHECK = 10 * 60e3;
const GH = 'https://api.github.com';

const line = (s, n) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const norm = (s) => line(s, 400).toLowerCase().replace(/[.!\s]+$/, '');
export const itemId = () => `sm_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

// the repository an Edge Delivery page's code is in (org/site), else null: the one whose access counts
export const repoOf = (url) => { const e = edsOf(url || ''); return e ? `${e.org}/${e.site}` : null; };
// where a site's memory is kept: its repository for an Edge Delivery page, else the page's site
export const siteKeyOf = (url, profiles) => { const r = repoOf(url); if (r) return `repo:${r}`; try { return siteOf(url, profiles) || null; } catch { return null; } };

// GitHub's answer: can this token push to the repository? { push, why } (why: push, no-push, token-refused, not-visible, no-token, no-repo);
// error: true when GitHub could not answer (nothing to keep then)
export async function githubAccess({ token, repo, fetch: f = globalThis.fetch }) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_]{20,255}$/.test(token)) return { push: false, why: 'no-token' };
  if (!/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(repo || '')) return { push: false, why: 'no-repo' };
  let r; try { r = await f(`${GH}/repos/${repo}`, { headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'stardust' }, signal: AbortSignal.timeout(8000) }); }
  catch { return { push: false, why: 'unreachable', error: true }; }
  if (r.status === 401) return { push: false, why: 'token-refused' };
  if (r.status === 403 || r.status === 404) return { push: false, why: 'not-visible' };
  if (!r.ok) return { push: false, why: `github-${r.status}`, error: true };
  const j = await r.json().catch(() => ({})); return j?.permissions?.push ? { push: true, why: 'push' } : { push: false, why: 'no-push' };
}
// a kept answer, now: { has, why } (why: push, expired, not-checked; a no keeps the reason its check gave: no-push (the token sees the
// repository and cannot push), not-visible (it cannot see it), token-refused (GitHub does not accept it), no-token (none came); a no kept
// before reasons were: token-no)
const NO_WHY = new Set(['no-push', 'not-visible', 'token-refused', 'no-token']);
export function accessNow(v, at = Date.now()) {
  if (!v) return { has: false, why: 'not-checked' }; if (!v.push) return { has: false, why: NO_WHY.has(v.why) ? v.why : 'token-no' };
  return Date.parse(v.at) > at - ACCESS_FRESH ? { has: true, why: 'push' } : { has: false, why: 'expired' };
}
// What a check found, in words that say what was checked: a token, never the person's account (a person who can push may hold a token
// that cannot: one not authorised for the organisation's single sign-on, or limited to other repositories). `fix` is what helps:
// 'replace' (another token), 'add' (a token: none was given), or nothing
export function accessFound({ repo, why }) {
  if (!repo) return { says: 'this page is not on a site with a GitHub repository', fix: null };
  if (why === 'push') return { says: `the GitHub token the extension has can push to ${repo}`, fix: null };
  if (why === 'no-push') return { says: `the GitHub token the extension has can read ${repo} but cannot push to it`, fix: 'replace' };
  if (why === 'not-visible') return { says: `the GitHub token the extension has cannot see ${repo}: it may not be authorised for the organisation (single sign-on), or it is limited to other repositories`, fix: 'replace' };
  if (why === 'token-refused') return { says: 'GitHub does not accept the token the extension has: it has expired or was revoked', fix: 'replace' };
  if (why === 'token-no') return { says: `the GitHub token the extension has cannot push to ${repo}: it may not be authorised for the organisation, or it is limited to other repositories`, fix: 'replace' };
  if (why === 'expired') return { says: `the GitHub token's access to ${repo} was last checked more than 12 hours ago: it is checked again when Stardust opens on the page`, fix: null };
  if (why === 'unreachable' || /^github-\d+$/.test(why || '')) return { says: 'GitHub could not be asked just now', fix: null };
  return { says: 'no GitHub token given', fix: 'add' };
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// where a token is given or replaced, said with what needs it
export const TOKEN_WHERE = "the extension's options, GitHub";
const fixWords = (fix, repo) => (fix === 'replace' ? ` Use another token (${TOKEN_WHERE}: Replace).` : fix === 'add' ? ` Give the extension a GitHub token that can push to ${repo} (${TOKEN_WHERE}).` : '');
// what a person without access is told when they try something that needs push access to the site's repository
export function noAccessText({ repo, why }, what = "Changing the site's memory") {
  if (!repo) return 'This page is not on a site with a GitHub repository: its memory is not changed from here.';
  const f = accessFound({ repo, why }); return `${what} needs push access to ${repo}: ${f.says}.${fixWords(f.fix, repo)}`;
}
// the line the memory view shows (and whoever asks whether this person may change the site's memory)
export function accessLine(a) {
  if (!a?.repo) return { says: 'This page is not on a site with a GitHub repository: what is agreed for it is read here, not changed.', fix: null };
  if (a.has) return { says: `You can change the site's memory: the GitHub token the extension has can push to ${a.repo}.`, fix: null };
  const f = accessFound(a); return { says: `${cap(f.says)}. You see the site's memory and change only yours.`, fix: f.fix };
}

// one item of the site's memory, checked and trimmed to its shape, else { error }
//   { id, kind, says, by: { owner, name }, at, from: { record, path }, status: kept | proposed (a rule waiting in its pull request),
//     design: { branch, pr, file }, edited: { by, at } }
export function itemOf(x) {
  if (!x || typeof x !== 'object') return { error: 'No item.' }; if (!ITEM_KINDS.includes(x.kind)) return { error: `An item is one of: ${ITEM_KINDS.join(', ')}.` };
  const says = line(x.says, 300); if (says.length < 3) return { error: 'Say it in a few words.' };
  const who = (o) => (o && typeof o === 'object' ? Object.fromEntries(Object.entries({ owner: line(o.owner, 200), name: line(o.name, 120) }).filter(([, v]) => v)) : undefined);
  const design = x.design && typeof x.design === 'object' && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(x.design.pr || '') ? { branch: line(x.design.branch, 80), pr: x.design.pr, file: 'design/DESIGN.md' } : undefined;
  return Object.fromEntries(Object.entries({ id: /^sm_[a-z0-9]{6,40}$/.test(x.id || '') ? x.id : itemId(), kind: x.kind, says, by: who(x.by), at: line(x.at, 40) || new Date().toISOString(),
    from: x.from && typeof x.from === 'object' ? Object.fromEntries(Object.entries({ record: /^r_[A-Za-z0-9_-]{4,90}$/.test(x.from.record || '') ? x.from.record : undefined, path: line(x.from.path, 300) || undefined }).filter(([, v]) => v)) : undefined,
    status: x.kind === 'rule' && design ? 'proposed' : 'kept', design, edited: x.edited?.owner ? { ...who(x.edited), at: line(x.edited.at, 40) } : undefined }).filter(([, v]) => v !== undefined));
}

// A person's own preferences and things ruled out on the site, from their records (newest first): what they may promote. Each is kept
// at the scope of the request it was said in (prefs.mjs: the block it was about, else its page; the whole site only in their own words),
// said in `where`; the same thing said again in that scope is one item, with its count and the other wordings (`same`: edited or
// forgotten with it)
export function ownPrefs(records, items = []) {
  const there = new Set((items || []).map((i) => norm(i.says)));
  return statedOf(records).slice(0, 60).map((x) => ({ kind: x.kind, says: x.says, record: x.record, ...(x.path ? { path: x.path } : {}), at: x.at, scope: x.scope, where: scopeWords(x.scope, { you: true }), count: x.count, same: x.same,
    ...(there.has(norm(x.says)) || there.has(norm(promoted(x.says, x.scope))) ? { site: true } : {}) }));
}
// is this one of the person's own (the words they stated, in a record of theirs)?
export const isOwn = (records, { record, kind, says }) => { const r = (records || []).find((x) => x?.id === record); if (!r) return false;
  return (kind === 'ruled-out' ? r.ruledOut : r.prefs || []).some((x) => norm(x) === norm(says)); };

// What of a record of someone else's is the site's (it was written while they had access): what was saved or promoted, what they ruled
// out, the intents chosen and declined, what was measured. Never a draft, a preference (theirs until promoted) or what they still want.
// A change loses its board node (another person's node of the same name is another thing).
export function sharedView(rec) {
  if (!rec || typeof rec !== 'object' || !rec.action || rec.action === 'comment' || rec.action === 'question') return null;
  const base = { id: rec.id, at: rec.at, action: rec.action, step: rec.step, scope: rec.scope || {}, shared: true, ...(rec.intent ? { intent: rec.intent } : {}) };
  if (rec.action === 'intent') return rec.step === 'chosen' || rec.step === 'declined' ? { ...base, says: rec.says, ...(rec.why ? { why: rec.why } : {}), changes: [], ruledOut: [], prefs: [] } : null;
  const changes = (rec.changes || []).filter((c) => rec.action === 'outcome' || c.status === 'saved' || c.status === 'promoted').map(({ on, in: _in, ...c }) => c);
  const ruledOut = Array.isArray(rec.ruledOut) ? rec.ruledOut : [];
  return changes.length || ruledOut.length ? { ...base, changes, ruledOut, prefs: [] } : null;
}

// The site's part of a memory brief: its items (each holds in the scope its words name) and what people with access did that bears on
// this action (this page, these blocks), as lines; records: sharedView's
const dateOf = (at) => String(at || '').slice(0, 10);
export function siteBrief({ items = [], records = [], scope = {}, max = 8 } = {}) {
  const rules = items.map((i) => `- ${i.kind === 'ruled-out' ? 'Ruled out: ' : ''}${i.says}${i.kind === 'rule' ? (i.status === 'proposed' ? ' (a rule of the design system: in DESIGN.md once its pull request is merged)' : ' (a rule of the design system)') : ''}`);
  const blocks = new Set(scope.blocks || []); const bears = (r) => r.scope?.page === scope.page || (blocks.size && (blocks.has(r.scope?.block) || (r.changes || []).some((c) => blocks.has(c.block))));
  const facts = (records || []).filter(Boolean).filter((r) => scope.reach === 'block' ? bears(r) : bears(r) || r.action === 'intent' && r.scope?.page === scope.page).slice(0, 30).flatMap((r) => {
    if (r.action === 'intent') return [`- an intent ${r.step}: "${line(r.says, 200)}"${r.why ? ` (why: ${line(r.why, 160)})` : ''} [${dateOf(r.at)}]`];
    return [...(r.changes || []).map((c) => `- ${line(c.what, 200)}${c.block ? ` (block ${c.block})` : ''}: ${r.action === 'outcome' ? `measured, ${line(c.why, 200)}` : c.status}${r.scope?.path ? `, on ${r.scope.path}` : ''} [${dateOf(r.at)}]`),
      ...(r.ruledOut || []).map((x) => `- ruled out: ${line(x, 200)}${r.scope?.path ? ` (on ${r.scope.path})` : ''}`)]; }).slice(0, max);
  return { rules, facts };
}

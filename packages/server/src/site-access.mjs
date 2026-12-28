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
// Who sees a site's data (docs/security.md, "Who sees a site's data"). What Stardust keeps for a site and shows to everyone working on
// it (the site's changes and board, shared sets of variants, its skills, usage data and maps, its design system as read, a redesign's
// drafts, what is agreed for it and what people with access did there) is for the people who can read the site, and nobody else.
//   read     whether a person can read the site's content: this server asks the site's content store itself (DA: a listing of the
//            site's folder), with the person's own token, which the extension's background sends on one call (site/access) and nothing
//            keeps. The answer is kept for the person and the repository (the memory's access rows, kind da:<org>/<site>): a yes holds
//            12 hours, a no is asked again whenever a token comes, and when the store cannot be asked nothing is kept.
//   reach    of a request, known once the person is: `shared` only for a person signed in with a session, on an Edge Delivery page
//            that is not a prepared page (a profile's), with a yes that still holds. Everything else is `personal`: no yes or a no,
//            a page without the extension (no token ever comes), a forwarding service's person, the developer's own token, a page off
//            Edge Delivery, a prepared page, a call that names no page.
//   personal a request's store is then a view that keeps every key as that person's own (its name ends in the person's own id,
//            me~<a hash of who they are>: a form no browser's space can have), except the families that are not a site's data
//            (GLOBAL: sessions, uploads by their hash, the board and what is on it, the Figma add-on's captures by their ids, what is
//            counted and bounded, access as checked, the engine's own lists) and the keys of the request's own browser space (they
//            end in it: threads, a space's versions and variants, already nobody else's). A family nobody listed is the person's
//            own, never shared. What a database keeps per site (what is agreed for it, the records that are the site's, design
//            drafts) is keyed by siteKey(reach, key), the person's own in the same way.
// With no people (the anonymous auth: this computer only) nothing changes.
import { edsOf } from './eds-url.mjs';

export const READ_FRESH = 12 * 3600e3; // a yes holds this long
export const READ_RECHECK = 10 * 60e3; // a yes younger than this is not asked about again when a token comes
const DA = 'https://admin.da.live';

// the repository whose content's read counts for a page (org/site of an Edge Delivery page), else null; and its access row's name
export const readRepoOf = (url) => { const e = edsOf(url || ''); return e ? `${e.org}/${e.site}` : null; };
export const readKey = (repo) => `da:${repo}`;

// The content store's answer: can this token read the site's folder? { read, why } (why: read, forbidden, empty, token-refused, no-token,
// no-repo); error: true when it could not answer (nothing to keep then). A listing of the folder proves a read only when it lists
// something: a folder the store does not have answers an empty list to anyone, so that says nothing (the site's content is elsewhere).
export async function contentRead({ token, repo, fetch: f = globalThis.fetch }) {
  if (typeof token !== 'string' || !token) return { read: false, why: 'no-token' };
  if (!/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(repo || '')) return { read: false, why: 'no-repo' };
  let r; try { r = await f(`${DA}/list/${repo}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) }); }
  catch { return { read: false, why: 'unreachable', error: true }; }
  if (r.status === 401) return { read: false, why: 'token-refused', error: true }; // (an ended sign-in says nothing of the person's access)
  if (r.status === 403) return { read: false, why: 'forbidden' };
  if (r.status === 404) return { read: false, why: 'empty' };
  if (!r.ok) return { read: false, why: `store-${r.status}`, error: true };
  const list = await r.json().catch(() => null); if (!Array.isArray(list)) return { read: false, why: 'store-answer', error: true };
  return list.length ? { read: true, why: 'read' } : { read: false, why: 'empty' };
}
// a kept answer, now: { has, why } (why: read, no-read, expired, not-checked); a no keeps what the store answered (found: forbidden, the
// store refused the sign-in; empty, it listed nothing), so what is said is what was checked
export function readNow(v, at = Date.now()) {
  if (!v) return { has: false, why: 'not-checked' }; if (!v.push) return { has: false, why: 'no-read', ...(v.why === 'forbidden' || v.why === 'empty' ? { found: v.why } : {}) };
  return Date.parse(v.at) > at - READ_FRESH ? { has: true, why: 'read' } : { has: false, why: 'expired' };
}

// ---------- a person's own id, and the store that keeps a request's keys as theirs ----------
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const ids = new Map(); // person → id (this process)
// me~<32 hex>: from who the person is (the memory's person id). A browser's space is letters, digits, _ and -: it can never be this
export async function personalId(person) { if (!person) return ''; if (ids.has(person)) return ids.get(person);
  const id = `me~${hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`stardust:person:${person}`))).slice(0, 32)}`; if (ids.size > 5000) ids.clear(); ids.set(person, id); return id; }
export const PERSONAL_ID = /^me~[0-9a-f]{32}$/;
// the families of keys that are not a site's data: a person's session; an upload by its hash; the inspiration board and what is on it (by
// the board's own id, the person's across sites); the Figma add-on's captures (by their ids: its plug-in asks without a person); what is
// counted and bounded per person; access as checked, per person; taste, per person; the engine's own lists; what is known of a host;
// who has a browser's space, where there is no database (space:<name>, below)
export const GLOBAL = /^(authsess|img|board|ref|figma|figma-page|figma-img|figma-file|usage|access|taste|engine|siteguard|space):|^figma-selftest$/;
// a browser's space as the overlay names one (sp_…): only such a space's keys are taken as the request's own. A space given any other
// name gets no exception, since a name chosen to equal a page's id or a block's name would make a shared key look like one of its own
export const OWN_SPACE = /^sp_[a-z0-9]{4,37}$/i;
// spaces: the person's other browsers' spaces (the memory's claims, where there is a database): their keys are theirs as well, so what the
// memory reads from the browser a thread was made in is still found
export function personalStore(store, { me, space = '', spaces = [] } = {}) { if (!store || !PERSONAL_ID.test(me || '')) return store; if (store.personal === me) return store;
  const tail = `:${me}`; const own = [...new Set([space, ...spaces])].filter((x) => OWN_SPACE.test(x || '')).map((x) => `:${x}`); const mine = own.length ? { test: (s) => own.some((t) => s.endsWith(t)) } : null;
  // (a name the store itself listed is the store's own name for a key, which a host may write otherwise than the key, the Node host's files
  // for one: read or deleted by that name, it is taken as it is. Only what deletes or lists a person's own does that: retention.mjs, which
  // keeps to the names of the person's own browsers and id)
  const listed = new Set();
  const k = (key) => { const s = String(key); return GLOBAL.test(s) || s.endsWith(tail) || (mine && mine.test(s)) || listed.has(s) ? s : `${s}${tail}`; };
  const view = { ...store, personal: me, shared: store, keyOf: k, get: (key) => store.get(k(key)), put: (key, v, o) => store.put(k(key), v, o),
    ...(typeof store.delete === 'function' ? { delete: (key) => store.delete(k(key)) } : {}),
    ...(typeof store.list === 'function' ? { list: async (...a) => { const names = await store.list(...a); for (const n of names) listed.add(n); return names; } } : {}) };
  view.mine = view; return view; } // (mine: the view itself, so a copy of it made elsewhere is not taken for it: unscoped)
// the store under a request's views of it (a person's own, a retained one: retention.mjs), for a host or a test that hands the same ctx to
// more than one request: each request's view is made from the store itself, never from the last request's
export const unscoped = (store) => { let s = store; for (let i = 0; i < 8 && s; i += 1) { if (s.unretained && s.self === s) s = s.unretained; else if (s.personal && s.shared && s.mine === s) s = s.shared; else break; } return s; };
// a key a database keeps per site (what is agreed for a site, its shared records, its design drafts), in a request's reach: the site's
// when shared, the person's own otherwise (<key>~<me>)
export const siteKey = (reach, key) => (!key || !reach || reach.shared || !reach.me ? key : `${key}~${reach.me}`);
export const personalSiteLike = (me) => `%~${me}`;

// ---------- whose a browser's space is ----------
// Where there are people, a browser's space is the person's who first used it, whatever its name: a request never has a space because
// it names it. The claim is the memory's where there is a database (spaces: memorydb.mjs spaceOwner); else the store keeps it, under a
// family of its own that is no site's data (space:<name> → { space, me, at }: the person's own id, never who they are), with no end. What a
// process learned of a claim holds a minute, so one given up elsewhere is seen. A name once claimed is never given to anyone else: when
// its person deletes everything of theirs it stays taken, by nobody (the claim keeps nothing of who had it), and whoever names it
// afterwards, they too, has a space of their own behind it. So what a second person kept behind a name is never hidden from them.
// spaceFor → the space as this request keeps it: the name itself when it is this person's, else <name>:<their own id>, a name no request
// can send (a request's space has no ':' and no '~'). Every key, turn and line named with it is then theirs alone: behind the same name
// they have a space of their own, nothing of the first person's is read or changed, and nothing is refused. When the claim cannot be
// read, the space is not taken as theirs.
export const CLAIM_FRESH = 60e3;
export const spaceKey = (space) => `space:${space}`;
const held = new WeakMap(); // per store: space → { me, at } as last read (this process)
// who has a space, as the store keeps it (nothing is claimed): their own id; '-' when the name is taken by nobody; null when it never was
async function storeHolder(store, space, now) { if (!held.has(store)) held.set(store, new Map()); const seen = held.get(store); const had = seen.get(space); if (had && now - had.at < CLAIM_FRESH) return had.me;
  const c = await store.get(spaceKey(space)); const got = c ? (PERSONAL_ID.test(c.me || '') ? c.me : '-') : null; if (got) { if (seen.size > 5000) seen.clear(); seen.set(space, { me: got, at: now }); } return got; }
async function storeClaim(store, space, me, now) { let got = await storeHolder(store, space, now); if (!got) { await store.put(spaceKey(space), { space, me, at: new Date(now).toISOString() }); got = (await storeHolder(store, space, now)) || me; } return got; }
// claimed: (space) → whether the database says it is this person's (claimed there when nobody had it), where the host has one
export async function spaceFor(ctx, { space, person, claimed = null, now = Date.now() }) { const me = await personalId(person); if (!space || !me) return space || '';
  let mine = false; try { mine = claimed ? await claimed(space) : (await storeClaim(unscoped(ctx.store), space, me, now)) === me; } catch (e) { console.error('[space]', e?.message || e); }
  return mine ? space : `${space}:${me}`; }
// Is a name a space that someone else has (a person, or nobody since its person deleted everything)? Nothing is claimed by asking. For a
// board a request names: without the extension a person's board goes by their space's name. taken: the database's answer, where there is
// one. When it cannot be read, the name is not taken as this person's
export async function spaceOthers(ctx, { space, person, taken = null, now = Date.now() }) { const me = await personalId(person); if (!space || !me) return false;
  try { if (taken) return await taken(space); const got = await storeHolder(unscoped(ctx.store), space, now); return !!got && got !== me; } catch (e) { console.error('[space]', e?.message || e); return true; } }
// (a person deleted everything of theirs: what this process holds of their claims goes with them)
export const releaseSpaces = (store, me) => { const seen = held.get(unscoped(store)); if (seen) for (const [sp, v] of seen) if (v.me === me) seen.delete(sp); };

// ---------- the reach of a request ----------
// A test's own answer, on a developer's computer only (SL_TEST_ACCESS=yes|no in the Node host's environment): never where a deployment
// is hosted (its marks, SL_HOSTED or SL_CHANNEL; a Worker host does not hand the variable on)
const testAnswer = (env) => (env && !env.SL_HOSTED && !env.SL_CHANNEL && /^(yes|no)$/.test(env.SL_TEST_ACCESS || '') ? env.SL_TEST_ACCESS : null);
// can this request's page have a shared reach at all? { repo } or { why }
export function checkable(user, url, page) {
  if (!user || user.via === 'anonymous') return { why: 'no-person' };
  if (user.via !== 'session') return { why: user.via === 'forwarded' ? 'forwarded' : 'not-a-session' };
  const repo = readRepoOf(url); if (!repo) return { why: url ? 'not-edge-delivery' : 'no-page' };
  if (page && !page.generic) return { why: 'prepared-page' };
  return { repo };
}
// → { shared, why, repo, me, at }: me is the person's own id ('' with no people: then nothing is theirs alone and the store stays as it is)
export async function reachOf(ctx, { user = ctx.user, url, page, person, access }) {
  const me = await personalId(person); if (!me) return { shared: true, why: 'no-people', repo: null, me: '' };
  const c = checkable(user, url, page); if (!c.repo) return { shared: false, why: c.why, repo: null, me };
  const forced = testAnswer(ctx.env); if (forced) return { shared: forced === 'yes', why: forced === 'yes' ? 'read' : 'no-read', repo: c.repo, me, test: true };
  const v = await access(readKey(c.repo)).catch(() => null); const now = readNow(v);
  return { shared: now.has, why: now.why, ...(now.found ? { found: now.found } : {}), repo: c.repo, me, at: v?.at || null };
}
// what the overlay says of it, in a line: what was checked (the person's Adobe sign-in, asked of the content store) and what it answered,
// never more (a store that lists nothing for a site says nothing of the person's rights: the content may be kept elsewhere). asked: what
// this call's own check ran into, when it could not be kept (the sign-in refused, the store not reached)
export function reachWords(reach, asked = null) {
  if (!reach || !reach.me) return '';
  if (reach.shared) return `Shared with the people who can read ${reach.repo || 'this site'}.`;
  const noRead = reach.found === 'forbidden' ? `DA refused your Adobe sign-in for ${reach.repo} (403): it may not have been given access to the site's content`
    : reach.found === 'empty' ? `DA lists nothing in ${reach.repo} for your Adobe sign-in: the site's content may be kept elsewhere, or not shared with it`
      : `DA did not show ${reach.repo}'s content to your Adobe sign-in`;
  const unchecked = asked === 'token-refused' ? 'DA no longer accepts your Adobe sign-in, so your read of this site could not be checked: sign in again'
    : asked === 'unreachable' || /^store-/.test(asked || '') ? 'DA could not be asked just now whether your Adobe sign-in reads this site'
      : 'your read of this site in DA has not been checked: no Adobe sign-in came with the request to check it with (sign in with the extension)';
  const why = { 'not-edge-delivery': 'this page is not on an Edge Delivery site', 'no-page': 'no page', 'prepared-page': 'this is a prepared page', forwarded: 'you are signed in by another service', 'not-a-session': 'you are signed in on this computer only',
    'no-read': noRead, expired: 'your read of this site in DA was last checked more than 12 hours ago, and is checked again when Stardust opens on the page', 'not-checked': unchecked }[reach.why] || unchecked;
  return `Only you see what is kept here: ${why}.`;
}

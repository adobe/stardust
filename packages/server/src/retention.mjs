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
// How long Stardust keeps things, and how a person's are deleted (docs/RETENTION.md).
//   Uploads (an image, a file attached to a message) are kept 30 days from when they were last given.
//   What holds the content of a site behind a login (threads, versions, variant sets, drafts, captures, the site's map and design files,
//   migrated pages) is kept 7 days from its last write: protectionOf says whether a site is behind one (this server's own read of the page
//   was refused, or it sits behind a login proxy), retainedStore gives every such write its end, sweepRetention deletes what a database
//   holds of it. dropSiteContent deletes at once what is kept of one site for one person (for when their access to it ends).
//   forgetEverything deletes everything this server holds of a person; writtenBy lists what they wrote to sites through Stardust, which
//   only they can remove there, with their own access.
// A host's store does the keeping: put(key, value, { ttl: seconds }), delete(key), list(prefix) (the Node host's file store, a Worker's KV).
import { edsOf } from './eds-url.mjs';
import { versionPlaceOk } from './site-write.mjs';
import { personOf, ownerOf, memoryFor, dropPerson } from './memorydb.mjs';
import { usageStore, hashOwner } from './model-usage.mjs';
import { sweepDrafts, draftSitesLike, dropDraftsLike } from './draft.mjs';
import { personalId, personalSiteLike, OWN_SPACE, PERSONAL_ID, releaseSpaces, spaceKey } from './site-access.mjs';

const DAY = 86400;
const secs = (v, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };
// seconds: an upload, the content of a site behind a login (a deployment or a test sets its own: SL_UPLOAD_TTL_S, SL_PROTECTED_TTL_S)
export const keepFor = (env = {}) => ({ upload: secs(env.SL_UPLOAD_TTL_S, 30 * DAY), content: secs(env.SL_PROTECTED_TTL_S, 7 * DAY) });
const clockOf = (ctx) => (typeof ctx?.clock === 'function' ? ctx.clock : Date.now);
const iso = (ms) => new Date(ms).toISOString();

// ---------- is a site behind a login? ----------
// Known per host, with when and why: a login proxy's host is one by its name; any other is asked once a day with this server's own read of
// the page, no credentials: refused (401, 407) or sent to a sign-in on another host, it is behind a login. An answer that is neither
// (the page read, or not found) says it is open; a read that fails (no answer, a server error) says nothing and what was known stands.
// A run whose read was refused that way and answered by the person's browser instead says so too (markProtected).
const guardKey = (host) => `siteguard:${host}`;
const LOCAL = /^(localhost|127(\.\d+){3}|\[::1\]|0\.0\.0\.0)$/;
const SIGN_IN = /log-?in|sign-?in|signon|sso|saml|oauth|openid|authorize|okta|adfs|idp|microsoftonline|accounts\./i;
// (403 alone is not a login: sites that keep automated readers out answer it to a server and open to a person's browser. Counting it would
// give the threads of an open site an end)
export const refusalOf = (r, origin) => { if (!r) return null; if ([401, 407].includes(r.status)) return `its page answered ${r.status} to a read without a login`;
  if (r.redirected && r.url) { try { const to = new URL(r.url); if (to.origin !== origin && SIGN_IN.test(to.host + to.pathname)) return `its page sends a reader without a login to a sign-in (${to.host})`; } catch {} } return null; };
const SITES = ['CREATE TABLE IF NOT EXISTS protected_sites (host TEXT PRIMARY KEY, site TEXT, at TEXT, why TEXT)'];
const made = new WeakMap(); const ensure = (db) => { if (!made.has(db)) made.set(db, db.batch(SITES.map((s) => db.prepare(s))).catch((e) => { made.delete(db); throw e; })); return made.get(db); };
const siteOfUrl = (url) => { const e = edsOf(url); return e ? `${e.org}/${e.site}` : null; };
async function keepGuard(ctx, host, url, v) { await ctx.store.put(guardKey(host), v);
  if (ctx.db) { try { await ensure(ctx.db); if (v.protected) await ctx.db.prepare('INSERT INTO protected_sites (host, site, at, why) VALUES (?, ?, ?, ?) ON CONFLICT(host) DO UPDATE SET site = excluded.site, at = excluded.at, why = excluded.why').bind(host, siteOfUrl(url), v.at, v.why || '').run();
    else await ctx.db.prepare('DELETE FROM protected_sites WHERE host = ?').bind(host).run(); } catch (e) { console.error('[retention] site', e?.message || e); } } return v; }
// what is known of the page's site: { protected, at, why }; never throws
export async function protectionOf(ctx, url, { fetch: get = ctx?.siteFetch || globalThis.fetch } = {}) { let u; try { u = new URL(url); } catch { return { protected: false }; }
  if (!/^https?:$/.test(u.protocol) || LOCAL.test(u.hostname)) return { protected: false }; const now = clockOf(ctx)(); const host = u.host;
  if (String(ctx.env?.SL_OPEN_HOSTS || '').split(',').map((h) => h.trim()).includes(host)) return { protected: false }; // (a deployment's word: a host that refuses this server for another reason than a login)
  try { const had = await ctx.store.get(guardKey(host)); if (had && now - Date.parse(had.at) < DAY * 1000) return had;
    if (edsOf(url)?.proxy) return await keepGuard(ctx, host, url, { protected: true, at: iso(now), why: 'it is read through its login proxy' });
    let r = null; try { r = await get(`${u.origin}${u.pathname}`, { redirect: 'follow', signal: AbortSignal.timeout(4000), headers: { accept: 'text/html' } }); r.body?.cancel?.().catch?.(() => {}); } catch {}
    const why = refusalOf(r, u.origin); if (why) return await keepGuard(ctx, host, url, { protected: true, at: iso(now), why });
    if (r && r.status < 500) return await keepGuard(ctx, host, url, { protected: false, at: iso(now) });
    return had || { protected: false, unknown: true }; }
  catch (e) { console.error('[retention] protection', e?.message || e); return { protected: false, unknown: true }; } }
// a site this server could not read and the person's browser could: behind a login from now
export async function markProtected(ctx, url, why = 'a run read it through the person\'s browser, this server being refused') { let u; try { u = new URL(url); } catch { return null; } if (LOCAL.test(u.hostname)) return null;
  try { const had = await ctx.store.get(guardKey(u.host)); if (had?.protected && clockOf(ctx)() - Date.parse(had.at) < DAY * 1000) return had; return await keepGuard(ctx, u.host, url, { protected: true, at: iso(clockOf(ctx)()), why }); } catch { return null; } }

// ---------- a store that gives the content of such a site its end ----------
// What is not a site's content keeps no end: who is signed in, what is counted and bounded, access as checked, usage data keys and sources,
// a site's skills, what is agreed for a site, a person's memory and taste, the engine's list of runs, uploads and the board (their own time), who has a browser's space.
const NOT_CONTENT = /^(authsess|attempts|usage|access|optelkey|optelsite|skills|siteitems|siterecords|taste|engine|siteguard|img|board|ref|decisions|sitepages|findings|records|intents|probes|creator-site|creator-copy|space):/;
export const isContentKey = (k) => !NOT_CONTENT.test(String(k));
// guard: () => protectionOf(…), asked once, and only when something is written
export function retainedStore(store, { guard, ttl }) { let known = null; const ask = () => (known ||= Promise.resolve().then(guard).catch(() => ({ protected: false })));
  const kept = { ...store, unretained: store, put: async (k, v, o) => { if (v == null || !isContentKey(k) || !(await ask())?.protected) return store.put(k, v, o); return store.put(k, v, { ...(o || {}), ttl: o?.ttl > 0 ? Math.min(o.ttl, ttl) : ttl }); } };
  kept.self = kept; return kept; }
// the store of a request (or of a run) on a page: its site's content kept for its time when the site is behind a login
// (a store made here for an earlier request, as it is, is made again for this one's page; a copy of one is taken as it is given)
export function storeFor(ctx, url) { const base = ctx.store?.self === ctx.store && ctx.store.unretained ? ctx.store.unretained : ctx.store; if (!url || !base) return base; const at = { ...ctx, store: base };
  return retainedStore(base, { guard: () => protectionOf(at, url), ttl: keepFor(ctx.env).content }); }

// ---------- what a database holds ----------
// The sites behind a login: their design drafts and migrated pages last written before the time kept go (draft.mjs); uploads past their time
// leave their person's account; what was kept of a deleted person's use goes once its week is over (model-usage.mjs). The numbers deleted.
export async function sweepRetention(ctx) { const now = clockOf(ctx)(); const keep = keepFor(ctx.env); const out = { drafts: 0, uploads: 0 };
  out.uploads = await usageStore({ db: ctx.db, store: ctx.store }).sweep({ now, uploadsBefore: now - keep.upload * 1000 }).catch((e) => { console.error('[retention] uploads', e?.message || e); return 0; });
  if (!ctx.db) return out;
  try { await ensure(ctx.db); const sites = ((await ctx.db.prepare('SELECT DISTINCT site FROM protected_sites WHERE site IS NOT NULL').all())?.results || []).map((r) => r.site);
    // (the site's drafts, and those people keep of it as their own, in a personal reach: <site>~me~…)
    for (const site of sites) for (const s of [site, ...(await draftSitesLike(ctx.db, `${site}~me~%`))]) out.drafts += await sweepDrafts(ctx.db, s, iso(now - keep.content * 1000)); } catch (e) { console.error('[retention] drafts', e?.message || e); }
  return out; }
let sweptAt = 0; // looked over once an hour while requests come (per process, or per Worker isolate), where there is a database
export function sweepSoon(ctx) { if (!ctx.db) return null; const now = Date.now(); if (now - sweptAt < 3600e3) return null; sweptAt = now;
  const job = sweepRetention(ctx).then((n) => { if (n.drafts || n.uploads) console.log(`[retention] deleted: ${n.drafts} draft rows of sites behind a login, ${n.uploads} uploads past their time`); }, () => {}); try { ctx.waitUntil?.(job); } catch {} return job; }

// ---------- whose a key is ----------
// A key is of a browser's space when both hold: its family is one this server writes with the space as the last part
// (threads:<page>:<space>: the list is IN_SPACE) and the space is named as the overlay names a browser's (sp_…: OWN_SPACE). A space given
// any other name is never matched that way, nor is a key of another family: such a name can be the last part of a key that is everybody's
// (a page's id, a block's name, a day). A key that ends in the person's own id (me~…, what a personal reach adds to every key) is theirs,
// whatever its family. The board and what is on it are named by their second part (board:<id>, ref:<id>:<ref>), and so is a browser's
// Figma file (figma-file:<space>, a space of the overlay's only). A host whose store names its keys without their separators
// (store.lossy: the Node host's files) is matched the same way, by how the name starts and ends.
// (written with the space last: handlers.mjs threads, views, fixes, variants, variantsdata, variantof, sitechanges; removed.mjs removed;
// outcomes.mjs probes; memorydb.mjs decisions, findings, intents, records, sitepages)
const IN_SPACE = new Set(['threads', 'views', 'fixes', 'variants', 'variantsdue', 'variantsdata', 'variantof', 'sitechanges', 'removed', 'probes', 'decisions', 'findings', 'intents', 'records', 'sitepages']);
const familyOf = (name) => /^[a-z0-9-]+/i.exec(name)?.[0] || '';
const ownForm = (id) => OWN_SPACE.test(id) || PERSONAL_ID.test(id); // a browser's space of the overlay's, or a person's own id
// the space a person is given behind a name that is someone else's (<name>:<their own id>, site-access.mjs spaceFor): theirs alone, as
// their own id is; every key written in it ends in that id, or has it before its device (a usage read)
const behind = (space, own) => !!own && typeof space === 'string' && space.endsWith(`:${own}`);
const endsAs = (fam, id) => PERSONAL_ID.test(id) || (OWN_SPACE.test(id) && IN_SPACE.has(fam));
// A board is a person's by an id a client makes at random (the extension's: bd_ and 12 hex; a browser's space of the overlay's) or by their
// own id (the board of a request that names neither). A board named any other way (the word a request without one falls to, a name from
// an address) is no one person's: it is never matched
export const BOARD_ID = /^bd_[0-9a-f]{12}$/i;
const boardForm = (id) => BOARD_ID.test(id) || ownForm(id);
// a usage read is kept per device, named after the space: optelread:<page>:<space>:<device>. Its space is the part before the device (a
// browser's own, or the person's own id: the end of a space they were given behind someone else's name)
const DEVICE = /[:_](mobile|desktop)$/;
function spaceOfKey(name, ids, lossy, boards = ids) {
  if (!lossy) { const seg = name.split(':'); const last = seg[seg.length - 1]; if (seg.length > 1 && ids.has(last) && endsAs(seg[0], last)) return last;
    if (['board', 'ref'].includes(seg[0]) && boardForm(seg[1]) && (ids.has(seg[1]) || boards.has(seg[1]))) return seg[1]; if (seg[0] === 'figma-file' && seg.length === 2 && ids.has(seg[1]) && OWN_SPACE.test(seg[1])) return seg[1];
    const before = seg[seg.length - 2]; if (seg[0] === 'optelread' && seg.length > 3 && DEVICE.test(`:${last}`) && ids.has(before) && ownForm(before)) return before; return null; }
  const fam = familyOf(name); const read = fam === 'optelread' && DEVICE.test(name) ? name.replace(DEVICE, '') : '';
  for (const id of ids) if ((name.endsWith(`_${id}`) && endsAs(fam, id)) || (boardForm(id) && (name === `board_${id}` || name.startsWith(`ref_${id}_`))) || (OWN_SPACE.test(id) && name === `figma-file_${id}`) || (ownForm(id) && read.endsWith(`_${id}`))) return id;
  for (const id of boards) if (boardForm(id) && (name === `board_${id}` || name.startsWith(`ref_${id}_`))) return id; return null; }
// A store may list only so many names, in the order of the alphabet (a Worker's KV: engine-proxy.mjs kvStore). Its listing then says so
// (names.cut: { listed, after: the last name it reached }), and what is kept under later names was not looked at. → null, or { listed,
// from: the family the listing ended in, families: those of a person's own keys that it did not reach, or not to their end }
const LOOKED_FOR = [...IN_SPACE, 'access', 'board', 'figma', 'figma-file', 'optelread', 'ref', 'space', 'taste'].sort();
const unseenOf = (names) => { const c = names?.cut; if (!c) return null; const after = String(c.after || ''); return { listed: Number(c.listed) || names.length, from: familyOf(after), families: LOOKED_FOR.filter((f) => `${f};` > after) }; };
const UNSEEN_AS = { threads: 'threads', views: 'versions', variants: 'variant sets', sitechanges: 'changes kept for a site', board: 'your board', ref: 'files on your board', figma: 'captures' };
const unseenSaid = (u) => { const may = u.families.map((f) => UNSEEN_AS[f]).filter(Boolean);
  return `This server's store listed its first ${u.listed.toLocaleString('en-US')} names only: what it keeps under names from "${u.from}" on, in the order of the alphabet, was not looked at.${may.length ? ` Of yours that may be: ${may.join(', ')}.` : ''}`; };
// A person's browsers: the spaces the memory says are theirs (a space is the first person's who signed in on it: the one this request came
// from is claimed first, and is theirs only if nobody had it). Without a database the store keeps who has a space (site-access.mjs
// spaceFor): the request's own space is the person's when they have it, else the name of their own they are given behind it.
async function spacesOf(ctx, person) { const out = new Set(); const me = !!person && person === personOf(ctx.user);
  if (ctx.db && person) { try { if (me) await memoryFor(ctx).ready; for (const r of (await ctx.db.prepare('SELECT space FROM spaces WHERE owner = ?').bind(ownerOf(person, '')).all())?.results || []) if (r.space) out.add(r.space); } catch (e) { console.error('[retention] spaces', e?.message || e); } }
  else if (me) { if (ctx.space) out.add(ctx.space); // (and the browsers the store says are theirs: space:<name>, site-access.mjs)
    try { const own = await personalId(person); const store = ctx.store; if (own && typeof store?.list === 'function') { const names = await store.list(''); if (names.cut) out.cut = names; for (const name of names.filter((n) => familyOf(n) === 'space')) { const c = await store.get(name).catch(() => null); if (c?.me === own && c.space) { out.add(c.space); (out.held ||= []).push(c.space); } } } }
    catch (e) { console.error('[retention] spaces', e?.message || e); } }
  // (and their own id: what a request in a personal reach keeps is named with it, as a space's keys are with the space: site-access.mjs)
  if (person) { const own = await personalId(person); if (own) out.add(own); } return out; }
// the part of a key between its family and its space, and whether it is of a site: a page of the site's hosts (a page's id is made from its
// host and path) or the site by its name (org/site)
const idPart = (s) => String(s).replace(/[^a-z0-9]+/gi, '_');
function siteTest(url) { const u = new URL(url); const e = edsOf(url);
  if (!e) { const h = idPart(u.host); return (mid) => mid === h || mid.startsWith(`u_${h}_`) || mid === `u_${h}` || mid.startsWith(`${h}_`) || mid.startsWith(u.host); }
  const hosts = new RegExp(`^u_[a-z0-9_]*?${idPart(e.site)}_${idPart(e.org)}_(aem_page|aem_live|preview_aem_new)(_|$)`, 'i'); const named = `${e.org}/${e.site}`; const lossyNamed = `${e.org}_${e.site}`;
  return (mid) => hosts.test(mid) || mid === named || mid.startsWith(`${named}/`) || mid.startsWith(`${named}@`) || mid.startsWith(`${named}:`) || mid === lossyNamed || mid.startsWith(`${lossyNamed}_`)
    || new RegExp(`(^|[^a-z0-9])[a-z0-9-]+--${e.site}--${e.org}\\.(aem\\.page|aem\\.live|preview\\.aem\\.new)`, 'i').test(mid); }
const middleOf = (name, space, lossy) => { const fam = familyOf(name); const rest = fam === 'optelread' ? name.slice(fam.length + 1).replace(DEVICE, '') : name.slice(fam.length + 1); const cut = rest.length - space.length - 1; return cut > 0 ? rest.slice(0, cut) : ''; };

// ---------- one site's content, of one person, deleted at once ----------
// For when a person's access to a site ends (the access check calls it): what is kept of the site's content in their browsers' spaces goes
// (threads, versions, variant sets and their data, the changes kept for the site in their space). Their memory of the site (records, what
// they prefer and ruled out) is theirs and stays; what is shared by everyone on the site stays for those who still have access.
// → { keys: the number deleted }
export async function dropSiteContent(ctx, { url, person = personOf(ctx.user) } = {}) { const store = ctx.store; if (!url || !person || typeof store?.list !== 'function' || typeof store?.delete !== 'function') return { keys: 0, unsupported: true };
  let of; try { of = siteTest(url); } catch { return { keys: 0 }; } const spaces = await spacesOf(ctx, person); if (!spaces.size) return { keys: 0 }; let n = 0; const names = await store.list('');
  for (const name of names) { const sp = spaceOfKey(name, spaces, store.lossy); if (!sp || !isContentKey(`${familyOf(name)}:`)) continue; if (!of(middleOf(name, sp, store.lossy))) continue; await store.delete(name); n += 1; }
  const unseen = unseenOf(names) || unseenOf(spaces.cut); return { keys: n, ...(unseen ? { unseen } : {}) }; }

// ---------- whose keys ----------
// What is a person's own in the store, for a delete of everything and for an export: their browsers' spaces and their own id (spacesOf),
// and their boards: those, and the inspiration board the request names when its id is one a client makes at random (one that is another
// person's browser's space is not theirs, and one named by a plain word is nobody's own).
// others(id): is a name a browser's space that someone else has (the memory's claim, or the store's where there is no database)
// ownBoard(id): is the board a file of their account of uploads names theirs: one of the above, or an id a client makes at random that is
// no other person's browser (asked once a board)
async function ownOf(ctx, person, board = null) { const store = ctx.store; const owner = ownerOf(person, ''); const spaces = await spacesOf(ctx, person); const boards = new Set(spaces); const ownId = await personalId(person);
  const others = async (id) => { if (ctx.db) { try { return !!(await ctx.db.prepare('SELECT 1 x FROM spaces WHERE space = ? AND owner != ?').bind(id, owner).first()); } catch { return true; } }
    if (typeof store?.get === 'function') { try { const c = await store.get(spaceKey(id)); return !!c && c.me !== ownId; } catch { return true; } } return false; };
  if (board && (BOARD_ID.test(board) || OWN_SPACE.test(board)) && !spaces.has(board) && !(await others(board))) boards.add(board);
  const asked = new Map(); const ownBoard = async (id) => { if (!asked.has(id)) asked.set(id, (boardForm(id) && boards.has(id)) || ((BOARD_ID.test(id) || OWN_SPACE.test(id)) && !(await others(id)))); return asked.get(id); };
  return { spaces, boards, ownId, others, ownBoard }; }
// a capture names the space it was made in: a browser's own that is theirs, or the one they were given behind someone else's, which ends
// in their own id; one made in a space given any other name is not taken as theirs
const ownCapture = (c, spaces, ownId) => !!c && typeof c === 'object' && ((spaces.has(c.space) && ownForm(c.space)) || behind(c.space, ownId));

// ---------- everything of a person, deleted ----------
// What this server holds of the signed-in person: their memory (records, pages, findings, intents, taste, access as checked), who they are
// and which browsers are theirs, every key written in those browsers' spaces (threads, versions, variant sets, drafts, the board and its
// files), their uploads, their sessions (the auth's own), the engine's conversations of their threads, their captures, their model use
// (the week's and the day's totals are kept under a one-way hash of who they are, so a delete never frees a limit: model-usage.mjs).
// What they made the site's stays the site's (what is agreed for a site, a draft design system, a site's skills).
// budget: the most keys deleted in one call (a Worker has so many calls to its store); more: true says to ask again.
// Uploads are counted as removed when they have gone from the store; those that stay, because they are not the person's alone, are said
// (kept.uploads). When the store's listing was cut, the answer says what was not looked at (unseen, and note in words): it never reads
// as everything gone when it could not see everything.
// → { removed: { memory, keys, threads, versions, sets, board, uploads, captures, sessions, conversations, usage, browsers }, kept, more,
//     unseen: { listed, from, families }, note }
export async function forgetEverything(ctx, { board = null, auth = null, budget = 500 } = {}) {
  const person = personOf(ctx.user); if (!person) return { error: 'Sign in to delete what Stardust keeps of you.', status: 401 };
  const store = ctx.store; const owner = ownerOf(person, ''); const can = typeof store?.list === 'function' && typeof store?.delete === 'function'; const now = clockOf(ctx)();
  const removed = { memory: 0, keys: 0, threads: 0, versions: 0, sets: 0, board: 0, uploads: 0, captures: 0, sessions: 0, conversations: 0, usage: 0, browsers: 0 }; let left = budget; let more = false;
  const { spaces, boards, ownId, ownBoard } = await ownOf(ctx, person, board);
  const convs = new Set(); const dropped = new Set(); const drop = async (name) => { if (left <= 0) { more = true; return false; } left -= 1; await store.delete(name); dropped.add(name); return true; };
  let names = []; let unseen = unseenOf(spaces.cut);
  if (can) { names = await store.list(''); unseen = unseenOf(names) || unseen;
    // the keys of their browsers' spaces and of their board; a thread's engine conversation is noted before it goes
    for (const name of names) { const sp = spaceOfKey(name, spaces, store.lossy, boards); if (!sp) continue; const fam = familyOf(name);
      if (fam === 'threads') { const ts = await store.get(name).catch(() => null); for (const t of Array.isArray(ts) ? ts : []) if (t?.engine?.conv != null) convs.add(t.engine.conv); }
      if (!(await drop(name))) break; removed.keys += 1; if (fam === 'threads') removed.threads += 1; else if (fam === 'views') removed.versions += 1; else if (fam === 'variants') removed.sets += 1; else if (fam === 'board' || fam === 'ref') removed.board += 1; }
    // what the memory keeps where there is no database, under their own owner id (a store that names keys without their separators names
    // a person's own ':' so too: a realm's)
    { const named = (k) => (store.lossy ? k.replace(/[:/]/g, '_') : k); const pre = named(`access:${owner}:`); const taste = named(`taste:${owner}`);
      for (const name of names) if ((name.startsWith(pre) || name === taste) && (await drop(name))) removed.keys += 1; }
    // the browsers' spaces the store says are theirs, where there is no database (site-access.mjs: space:<name>, read once, above): the
    // names stay taken, by nobody, with nothing of who had them, so nobody else is ever given what a name once held or hid
    for (const sp of spaces.held || []) { if (left <= 0) { more = true; break; } left -= 1; await store.put(spaceKey(sp), { space: sp }); removed.browsers += 1; } releaseSpaces(store, ownId);
    // their captures (a capture names the space it was made in: a browser's own that is theirs, or the one they were given behind someone
    // else's, which ends in their own id; one made in a space given any other name is not taken as theirs)
    for (const name of names.filter((n) => familyOf(n) === 'figma' && /^figma[:_]/.test(n))) { const c = await store.get(name).catch(() => null); if (ownCapture(c, spaces, ownId) && (await drop(name))) removed.captures += 1; }
  }
  // their uploads, by their account of them, which goes. An image goes when nobody else gave the same one in its time. A file attached
  // to a message is named with the board it is kept on (ref:<board>:<id>): it goes when that board is theirs (one of the above, or an id a
  // client makes at random that is no other person's browser). What is not theirs alone stays for its own time and is said: an image
  // someone else gave too, a file on a board named by a plain word or that is someone else's, a file counted before its board was kept
  // with it (ref:<id>) that did not go with a board of theirs. Counted as removed: what has gone from the store
  const usage = usageStore({ db: ctx.db, store }); const keep = keepFor(ctx.env).upload * 1000; let stay = 0;
  const fileLeft = (id) => names.some((n) => !dropped.has(n) && (store.lossy ? n.startsWith('ref_') && n.endsWith(`_${id}`) : n.startsWith('ref:') && n.endsWith(`:${id}`)));
  try { if (typeof store?.delete === 'function') for (const u of await usage.uploadsOf(owner)) { const seg = String(u.id).split(':'); let went = false;
      if (/^img:[a-f0-9]{16,64}$/.test(u.id)) { if (!(await usage.sharedUpload(owner, u.id, now - keep))) { if (!(await drop(u.id))) break; went = true; } }
      else if (seg[0] === 'ref' && seg.length === 3) { if (await ownBoard(seg[1])) { if (!(await drop(u.id))) break; went = true; } }
      else if (seg[0] === 'ref' && seg.length === 2) went = can && !unseen && !fileLeft(seg[1]);
      await usage.dropUpload(owner, u.id, { now, keep }); if (went) removed.uploads += 1; else stay += 1; } }
  catch (e) { console.error('[forget] uploads', e?.message || e); }
  const stays = stay ? { uploads: `${stay} upload${stay === 1 ? ' stays until its' : 's stay until their'} time ends: an image someone else gave too, or a file attached on a board that is not yours alone.` } : {};
  if (more) return { removed, more: true, ...(stay ? { kept: stays } : {}) };
  // the engine's conversations of their threads (those still running are stopped and go when they have ended)
  if (convs.size && typeof ctx.engine?.forget === 'function') { try { const r = await ctx.engine.forget([...convs]); removed.conversations = Number(r?.removed || 0); if (r?.waiting?.length || r?.queued) await queueForget(store, r.waiting?.length ? r.waiting : [...convs]); }
    catch (e) { console.error('[forget] engine', e?.message || e); await queueForget(store, [...convs]).catch(() => {}); } }
  // their memory, who they are, their browsers
  const mem = memoryFor(ctx); if (mem.db) { const r = await mem.forget({ all: true }); removed.memory = Number(r?.deleted || 0); const p = await dropPerson(ctx.db, person, { store }); removed.memory += p.rows; removed.browsers += p.spaces;
    // what they kept of sites as their own, where their reach was personal (what is agreed "for the site" there, design drafts): theirs, so it goes
    try { const like = personalSiteLike(await personalId(person)); const r2 = await ctx.db.prepare('DELETE FROM site_items WHERE site LIKE ?').bind(like).run(); removed.memory += Number(r2?.meta?.changes || 0) + await dropDraftsLike(ctx.db, like); } catch (e) { console.error('[forget] personal', e?.message || e); } }
  // their model use: the rows go; the week's and the day's totals stay under a hash of who they are
  try { removed.usage = await usage.forget(owner, { who: await hashOwner(owner, ctx.env), now }); } catch (e) { console.error('[forget] usage', e?.message || e); }
  // their sessions: the auth's own to end (this request's among them: they are signed out)
  if (typeof auth?.forget === 'function') { try { removed.sessions = Number(await auth.forget(ctx, ctx.user)) || 0; } catch (e) { console.error('[forget] sessions', e?.message || e); } }
  return { removed, kept: { site: 'What you made the site\'s stays the site\'s: what is agreed for a site, a draft design system, its skills.', usage: 'This week\'s totals of your model use stay, under a one-way hash, until the week is over: a delete does not free a limit.',
    // (said when the request's space, or one of theirs, has a name of its own choosing: what is kept under such a name is not matched by
    // it, so it was left. A space they were given behind someone else's name ends in their own id: all of it went, and nothing is said)
    ...([...spaces, ctx.space].some((s) => s && !ownForm(s) && !behind(s, ownId)) ? { named: 'What is kept under a space named in an address stays.' } : {}), ...stays },
    ...(can ? (unseen ? { unseen, note: unseenSaid(unseen) } : {}) : { note: 'This server\'s store cannot list its keys: threads and versions kept in your browsers\' spaces were not deleted.' }) }; }
// ---------- everything of a person, exported ----------
// What a delete of everything would remove from the store, read instead: the same walk over the store's names by the same tests (the
// keys of their browsers' spaces, of their own id and of their board; what the memory keeps under their name where there is no database;
// their captures), each key with its value, and their account of uploads (an image they gave is their own file: its content is not
// copied). The files they attached to messages are taken from that account, by the test a delete uses (ref:<board>:<id> on a board of
// theirs), whether the request names the board or not. The board the request names by an id a client makes is read by that id alone, so
// of what is kept on it the export holds its list and what the list has, and of the files attached there only those their account names
// (one counted before its board was kept with it, ref:<id>, by its id): never a file somebody else attached there.
// In the names' order, as many keys as budget bytes take: more: true and after say where the next call goes on. A listing that was cut
// is said as a delete says it. Not in it: their sessions, the engine's conversations, their model use (usage/mine), and whatever a
// deployment keeps beside core. → { keys: { name: value }, browsers, uploads: [{ id, bytes, kind, at }], more, after, unseen, note }
export async function everythingOf(ctx, { board = null, after = '', budget = 4e6 } = {}) {
  const person = personOf(ctx.user); if (!person) return { error: 'Sign in to export what Stardust keeps of you.', status: 401 };
  const store = ctx.store; const owner = ownerOf(person, ''); const { spaces, boards, ownId, ownBoard } = await ownOf(ctx, person, board); const keys = {}; let size = 0; let more = false; let last = String(after || ''); let unseen = unseenOf(spaces.cut);
  const uploads = await usageStore({ db: ctx.db, store }).uploadsOf(owner).catch(() => []);
  if (typeof store?.list === 'function') { const names = await store.list(''); unseen = unseenOf(names) || unseen; const named = (k) => (store.lossy ? k.replace(/[:/]/g, '_') : k); const pre = named(`access:${owner}:`); const taste = named(`taste:${owner}`);
    // the files their account names: on a board of theirs (attached, by the store's name), or with no board kept (loose, by the file's id)
    const attached = new Set(); const loose = new Set(); for (const u of uploads) { const seg = String(u.id).split(':'); if (seg[0] !== 'ref') continue; if (seg.length === 3 && (await ownBoard(seg[1]))) attached.add(named(u.id)); else if (seg.length === 2) loose.add(seg[1]); }
    // the board the request names, when it is theirs by its id only (no browser's space of theirs, not their own id), and what its list has
    const byId = board && boards.has(board) && !spaces.has(board) ? board : null; const listed = new Set(); if (byId) for (const e of (await store.get(`board:${byId}`).catch(() => null)) || []) if (e?.id) listed.add(String(e.id));
    const onIt = byId ? named(`ref:${byId}:`) : null; const onBoard = (name) => { if (!onIt || !name.startsWith(onIt)) return null; const id = name.slice(onIt.length); return listed.has(id) || loose.has(id); };
    for (const name of [...names].sort()) { if (last && name <= last) continue; let v; let mine = attached.has(name) || (onBoard(name) ?? (!!spaceOfKey(name, spaces, store.lossy, boards) || name.startsWith(pre) || name === taste));
      if (!mine && familyOf(name) === 'figma' && /^figma[:_]/.test(name)) { v = await store.get(name).catch(() => null); mine = ownCapture(v, spaces, ownId); }
      if (!mine) continue; if (v === undefined) v = await store.get(name).catch(() => null); if (v == null) continue; const bytes = JSON.stringify(v).length;
      if (size && size + bytes > budget) { more = true; break; } keys[name] = v; size += bytes; last = name; } }
  const first = !after ? { browsers: [...spaces].filter((s) => s !== ownId), uploads } : {};
  return { keys, ...first, ...(more ? { more: true, after: last } : {}), ...(unseen ? { unseen, note: unseenSaid(unseen) } : {}) }; }
// conversations to delete once their run has ended (or once the engine runs the code that can): kept in the store, taken up when the engine starts
export const FORGET_KEY = 'engine:forget';
async function queueForget(store, ids) { const had = (await store.get(FORGET_KEY)) || []; await store.put(FORGET_KEY, [...new Set([...had, ...ids])].slice(-2000)); }
export async function forgetQueued(store, engine) { const ids = (await store.get(FORGET_KEY).catch(() => null)) || []; if (!ids.length || typeof engine?.forget !== 'function') return 0;
  const r = await engine.forget(ids); await store.put(FORGET_KEY, r?.waiting?.length ? r.waiting : null); return Number(r?.removed || 0); }

// ---------- what a person wrote to sites through Stardust ----------
// Drafts and pages saved to a site's content, and branches (with their pull requests) written to its code, from what their browsers' spaces
// keep (variant sets, new pages, versions saved as pages) and their records (a block's code). Stardust cannot remove them: the person can,
// with their own access (the extension lists and deletes them). → { sites: [{ site, documents: [{ url, path, kind, at, via }], branches:
// [{ branch, pr, kind, at }] }] }
export async function writtenBy(ctx) { const person = personOf(ctx.user); const store = ctx.store; const spaces = await spacesOf(ctx, person); const sites = new Map(); let unseen = unseenOf(spaces.cut);
  const at = (site) => { if (!sites.has(site)) sites.set(site, { site, documents: new Map(), branches: new Map() }); return sites.get(site); };
  const docOf = (p) => { const x = String(p || ''); return x.endsWith('/') ? `${x}index` : x.replace(/\.html$/, ''); }; const nameOf = (e) => `${e.org}/${e.site}`;
  const SITE = /^[a-z0-9-]+\/[a-z0-9-]+$/; const prSite = (pr) => /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/\d+$/.exec(pr || '')?.[1] || null;
  const names = spaces.size && typeof store?.list === 'function' ? await store.list('') : []; unseen = unseenOf(names) || unseen; // (a listing that was cut: said with the list, as a delete says it)
  for (const name of names) { const sp = spaceOfKey(name, spaces, store.lossy); if (!sp) continue; const fam = familyOf(name); if (!['variants', 'threads', 'views'].includes(fam)) continue;
    // Only what is where the record itself says: a document on the site its set, thread or version belongs to (the site this server recorded
    // with it; for a record from before it did, the site of the page the key is of) and at the path the set, the thread or the version names.
    // An address a record holds that is anywhere else is left out: it is not listed, so it is never removed
    const mid = middleOf(name, sp, store.lossy); const ofKey = (e) => { try { return siteTest(`https://main--${e.site}--${e.org}.aem.page/`)(mid); } catch { return false; } };
    const siteFor = (recorded, e) => (typeof recorded === 'string' && SITE.test(recorded) ? recorded === nameOf(e) : ofKey(e)) ? nameOf(e) : null;
    const doc = (recorded, url, path, kind, when, via) => { const e = /^https:\/\//.test(String(url || '')) ? edsOf(String(url)) : null; if (!e || e.doc !== docOf(path)) return null; const site = siteFor(recorded, e); if (!site) return null; const u = new URL(url); const s = at(site);
      if (!s.documents.has(u.pathname)) s.documents.set(u.pathname, { url: `${u.origin}${u.pathname}`, path: u.pathname, kind, ...(when ? { at: when } : {}), ...(via ? { via } : {}) }); return site; };
    const branch = (site, b, pr, kind, when) => { if (!site || typeof b !== 'string' || !/^sl-[A-Za-z0-9._-]{1,120}$/.test(b)) return; const s = at(site); const had = s.branches.get(b); const own = prSite(pr) === site ? pr : null;
      s.branches.set(b, { branch: b, ...(own || had?.pr ? { pr: own || had.pr } : {}), kind: had?.kind || kind, ...(when || had?.at ? { at: when || had.at } : {}) }); };
    const v = await store.get(name).catch(() => null);
    for (const x of Array.isArray(v) ? v : []) { if (!x || typeof x !== 'object') continue;
      if (fam === 'variants') { let site = null; if (x.output !== 'changed-page') for (const m of (x.variants || []).filter((m) => m && !m.draft && typeof m.url === 'string')) site = doc(x.site, m.url, m.path, 'variant', m.savedAt || x.at, m.via) || site;
        const ver = x.version; const verOk = versionPlaceOk(ver); if (verOk) site = doc(x.site, ver.url, ver.path, 'version', ver.at, ver.via) || site;
        // (a set whose documents are not listed: its branch is listed only with the site this server recorded, or its pull request's when the key's page is of it)
        if (!site) { const e = SITE.test(x.site || '') ? { org: x.site.split('/')[0], site: x.site.split('/')[1] } : prSite(x.pr) && SITE.test(prSite(x.pr)) ? { org: prSite(x.pr).split('/')[0], site: prSite(x.pr).split('/')[1] } : null; site = e ? siteFor(x.site, e) : null; }
        if (x.branch) branch(site, x.branch, x.pr, 'variants', x.at); if (verOk && ver.branch === `sl-${ver.slug}`) branch(site, ver.branch, null, 'version', ver.at); }
      else if (fam === 'threads') for (const e of x.entries || []) { const w = e?.newPage?.written; if (!w?.url) continue; const site = doc(w.site, w.url, e.newPage.path, 'new-page', w.at, w.via); if (site && w.branch) branch(site, w.branch, null, 'new-page', w.at); }
      else if (x.eds?.status === 'done' && x.eds.url && typeof x.eds.slug === 'string') { const e = edsOf(String(x.eds.url)); if (!e || !versionPlaceOk({ slug: x.eds.slug, path: e.doc })) continue; /* a version's own place: among its page's versions, or its folder /<slug>/ from before */ const site = doc(null, x.eds.url, e.doc, 'version', x.eds.at); if (site && x.eds.branch) branch(site, x.eds.branch, null, 'version', x.eds.at); } } }
  // a block's code (its branch and pull request are in the person's record of the save, with the repository this server recorded; a record
  // from before it did names its site by its host)
  const mem = memoryFor(ctx); if (mem.db) { const mine = await mem.mine().catch(() => null); for (const r of mine?.records || []) { const d = r.data; if (!d || d.step !== 'save') continue;
    const b = d.ref?.branch || /its code on (sl-[A-Za-z0-9._-]+)/.exec((d.changes || []).map((c) => c.why || '').join(' '))?.[1]; if (!b || !/^sl-[A-Za-z0-9._-]{1,120}$/.test(b)) continue;
    const host = /^[a-z0-9-]+--([a-z0-9-]+)--([a-z0-9-]+)\.(aem\.page|aem\.live|preview\.aem\.new)$/.exec(r.site || ''); const site = SITE.test(d.ref?.repo || '') ? d.ref.repo : host ? `${host[2]}/${host[1]}` : null; if (!site) continue;
    const s = at(site); const had = s.branches.get(b); const pr = prSite(d.ref?.pr) === site ? d.ref.pr : null; s.branches.set(b, { branch: b, ...(pr || had?.pr ? { pr: pr || had.pr } : {}), kind: had?.kind || d.action || 'block', ...(d.at || r.at || had?.at ? { at: had?.at || d.at || r.at } : {}) }); } }
  return { sites: [...sites.values()].map((s) => ({ site: s.site, documents: [...s.documents.values()], branches: [...s.branches.values()] })).filter((s) => s.documents.length || s.branches.length).sort((a, b) => a.site.localeCompare(b.site)),
    ...(unseen ? { unseen, note: unseenSaid(unseen) } : {}) }; }

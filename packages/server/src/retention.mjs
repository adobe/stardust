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
import { personOf, ownerOf, memoryFor, dropPerson } from './memorydb.mjs';
import { usageStore, hashOwner } from './model-usage.mjs';
import { sweepDrafts, draftSitesLike, dropDraftsLike } from './draft.mjs';
import { personalId, personalSiteLike } from './site-access.mjs';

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
// a site's skills, what is agreed for a site, a person's memory and taste, the engine's list of runs, uploads and the board (their own time).
const NOT_CONTENT = /^(authsess|attempts|usage|access|optelkey|optelsite|skills|siteitems|siterecords|taste|engine|siteguard|img|board|ref|decisions|sitepages|findings|records|intents|probes|creator-site|creator-copy):/;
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
// A key names the browser's space it was written in as its last part (threads:<page>:<space>, views:…, variants:…), or as its second for
// the board and what is on it (board:<id>, ref:<id>:<ref>, figma-file:<space>). A host whose store names its keys without their separators
// (store.lossy: the Node host's files) is matched by how the name ends or starts.
function spaceOfKey(name, ids, lossy, boards = ids) {
  if (!lossy) { const seg = name.split(':'); if (seg.length > 1 && ids.has(seg[seg.length - 1])) return seg[seg.length - 1]; if (['board', 'ref', 'figma-file'].includes(seg[0]) && (ids.has(seg[1]) || (seg[0] !== 'figma-file' && boards.has(seg[1])))) return seg[1]; return null; }
  for (const id of ids) if (name.endsWith(`_${id}`) || name.startsWith(`ref_${id}_`)) return id; for (const id of boards) if (name === `board_${id}` || name.startsWith(`ref_${id}_`)) return id; return null; }
const familyOf = (name) => /^[a-z0-9-]+/i.exec(name)?.[0] || '';
// A person's browsers: the spaces the memory says are theirs (a space is the first person's who signed in on it: the one this request came
// from is claimed first, and is theirs only if nobody had it). Without a database nothing ties a space to a person but holding it: the
// request's own space is then the person's.
async function spacesOf(ctx, person) { const out = new Set(); const me = !!person && person === personOf(ctx.user);
  if (ctx.db && person) { try { if (me) await memoryFor(ctx).ready; for (const r of (await ctx.db.prepare('SELECT space FROM spaces WHERE owner = ?').bind(ownerOf(person, '')).all())?.results || []) if (r.space) out.add(r.space); } catch (e) { console.error('[retention] spaces', e?.message || e); } }
  else if (me && ctx.space) out.add(ctx.space);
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
const middleOf = (name, space, lossy) => { const fam = familyOf(name); const rest = name.slice(fam.length + 1); const cut = rest.length - space.length - 1; return cut > 0 ? rest.slice(0, cut) : ''; };

// ---------- one site's content, of one person, deleted at once ----------
// For when a person's access to a site ends (the access check calls it): what is kept of the site's content in their browsers' spaces goes
// (threads, versions, variant sets and their data, the changes kept for the site in their space). Their memory of the site (records, what
// they prefer and ruled out) is theirs and stays; what is shared by everyone on the site stays for those who still have access.
// → { keys: the number deleted }
export async function dropSiteContent(ctx, { url, person = personOf(ctx.user) } = {}) { const store = ctx.store; if (!url || !person || typeof store?.list !== 'function' || typeof store?.delete !== 'function') return { keys: 0, unsupported: true };
  let of; try { of = siteTest(url); } catch { return { keys: 0 }; } const spaces = await spacesOf(ctx, person); if (!spaces.size) return { keys: 0 }; let n = 0;
  for (const name of await store.list('')) { const sp = spaceOfKey(name, spaces, store.lossy); if (!sp || !isContentKey(`${familyOf(name)}:`)) continue; if (!of(middleOf(name, sp, store.lossy))) continue; await store.delete(name); n += 1; }
  return { keys: n }; }

// ---------- everything of a person, deleted ----------
// What this server holds of the signed-in person: their memory (records, pages, findings, intents, taste, access as checked), who they are
// and which browsers are theirs, every key written in those browsers' spaces (threads, versions, variant sets, drafts, the board and its
// files), their uploads, their sessions (the auth's own), the engine's conversations of their threads, their captures, their model use
// (the week's and the day's totals are kept under a one-way hash of who they are, so a delete never frees a limit: model-usage.mjs).
// What they made the site's stays the site's (what is agreed for a site, a draft design system, a site's skills).
// budget: the most keys deleted in one call (a Worker has so many calls to its store); more: true says to ask again.
// → { removed: { memory, keys, threads, versions, sets, board, uploads, captures, sessions, conversations, usage, browsers }, kept, more }
export async function forgetEverything(ctx, { board = null, auth = null, budget = 500 } = {}) {
  const person = personOf(ctx.user); if (!person) return { error: 'Sign in to delete what Stardust keeps of you.', status: 401 };
  const store = ctx.store; const owner = ownerOf(person, ''); const can = typeof store?.list === 'function' && typeof store?.delete === 'function'; const now = clockOf(ctx)();
  const removed = { memory: 0, keys: 0, threads: 0, versions: 0, sets: 0, board: 0, uploads: 0, captures: 0, sessions: 0, conversations: 0, usage: 0, browsers: 0 }; let left = budget; let more = false;
  // (their inspiration board, by the id the request names: one that is another person's browser's space is not theirs)
  const spaces = await spacesOf(ctx, person); const boards = new Set(spaces);
  if (board && /^[a-z0-9_-]{4,40}$/i.test(board) && !spaces.has(board)) { let others = false; if (ctx.db) { try { others = !!(await ctx.db.prepare('SELECT 1 x FROM spaces WHERE space = ? AND owner != ?').bind(board, owner).first()); } catch { others = true; } } if (!others) boards.add(board); }
  const convs = new Set(); const drop = async (name) => { if (left <= 0) { more = true; return false; } left -= 1; await store.delete(name); return true; };
  if (can) { const names = await store.list('');
    // the keys of their browsers' spaces and of their board; a thread's engine conversation is noted before it goes
    for (const name of names) { const sp = spaceOfKey(name, spaces, store.lossy, boards); if (!sp) continue; const fam = familyOf(name);
      if (fam === 'threads') { const ts = await store.get(name).catch(() => null); for (const t of Array.isArray(ts) ? ts : []) if (t?.engine?.conv != null) convs.add(t.engine.conv); }
      if (!(await drop(name))) break; removed.keys += 1; if (fam === 'threads') removed.threads += 1; else if (fam === 'views') removed.versions += 1; else if (fam === 'variants') removed.sets += 1; else if (fam === 'board' || fam === 'ref') removed.board += 1; }
    // what the memory keeps where there is no database, under their own id
    { const sep = store.lossy ? '_' : ':'; const pre = `access${sep}p${sep}${person}${sep}`; const taste = `taste${sep}p${sep}${person}`;
      for (const name of names) if ((name.startsWith(pre) || name === taste) && (await drop(name))) removed.keys += 1; }
    // their captures (a capture names the space it was made in)
    for (const name of names.filter((n) => familyOf(n) === 'figma' && /^figma[:_]/.test(n))) { const c = await store.get(name).catch(() => null); if (c && typeof c === 'object' && spaces.has(c.space) && (await drop(name))) removed.captures += 1; }
  }
  // their uploads: an image goes when nobody else gave the same one; the account of what they uploaded goes
  const usage = usageStore({ db: ctx.db, store });
  try { const ups = await usage.uploadsOf(owner); for (const u of ups) { if (/^img:[a-f0-9]{16,64}$/.test(u.id) && typeof store?.delete === 'function' && !(await usage.sharedUpload(owner, u.id))) { if (left <= 0) { more = true; break; } left -= 1; await store.delete(u.id); } await usage.dropUpload(owner, u.id); removed.uploads += 1; } }
  catch (e) { console.error('[forget] uploads', e?.message || e); }
  if (more) return { removed, more: true };
  // the engine's conversations of their threads (those still running are stopped and go when they have ended)
  if (convs.size && typeof ctx.engine?.forget === 'function') { try { const r = await ctx.engine.forget([...convs]); removed.conversations = Number(r?.removed || 0); if (r?.waiting?.length || r?.queued) await queueForget(store, r.waiting?.length ? r.waiting : [...convs]); }
    catch (e) { console.error('[forget] engine', e?.message || e); await queueForget(store, [...convs]).catch(() => {}); } }
  // their memory, who they are, their browsers
  const mem = memoryFor(ctx); if (mem.db) { const r = await mem.forget({ all: true }); removed.memory = Number(r?.deleted || 0); const p = await dropPerson(ctx.db, person, { store }); removed.memory += p.rows; removed.browsers = p.spaces;
    // what they kept of sites as their own, where their reach was personal (what is agreed "for the site" there, design drafts): theirs, so it goes
    try { const like = personalSiteLike(await personalId(person)); const r2 = await ctx.db.prepare('DELETE FROM site_items WHERE site LIKE ?').bind(like).run(); removed.memory += Number(r2?.meta?.changes || 0) + await dropDraftsLike(ctx.db, like); } catch (e) { console.error('[forget] personal', e?.message || e); } }
  // their model use: the rows go; the week's and the day's totals stay under a hash of who they are
  try { removed.usage = await usage.forget(owner, { who: await hashOwner(owner, ctx.env), now }); } catch (e) { console.error('[forget] usage', e?.message || e); }
  // their sessions: the auth's own to end (this request's among them: they are signed out)
  if (typeof auth?.forget === 'function') { try { removed.sessions = Number(await auth.forget(ctx, ctx.user)) || 0; } catch (e) { console.error('[forget] sessions', e?.message || e); } }
  return { removed, kept: { site: 'What you made the site\'s stays the site\'s: what is agreed for a site, a draft design system, its skills.', usage: 'This week\'s totals of your model use stay, under a one-way hash, until the week is over: a delete does not free a limit.' },
    ...(can ? {} : { note: 'This server\'s store cannot list its keys: threads and versions kept in your browsers\' spaces were not deleted.' }) }; }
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
export async function writtenBy(ctx) { const person = personOf(ctx.user); const store = ctx.store; const spaces = await spacesOf(ctx, person); const sites = new Map();
  const at = (site) => { if (!sites.has(site)) sites.set(site, { site, documents: new Map(), branches: new Map() }); return sites.get(site); };
  const doc = (url, kind, when, via) => { const e = edsOf(url); if (!e) return; const u = new URL(url); const s = at(`${e.org}/${e.site}`); if (!s.documents.has(u.pathname)) s.documents.set(u.pathname, { url: `${u.origin}${u.pathname}`, path: u.pathname, kind, ...(when ? { at: when } : {}), ...(via ? { via } : {}) }); };
  const branch = (site, name, pr, kind, when) => { if (!site || typeof name !== 'string' || !/^sl-[A-Za-z0-9._-]{1,120}$/.test(name)) return; const s = at(site); const had = s.branches.get(name); s.branches.set(name, { branch: name, ...(pr || had?.pr ? { pr: pr || had.pr } : {}), kind: had?.kind || kind, ...(when || had?.at ? { at: when || had.at } : {}) }); };
  const siteOf = (url) => { const e = url && edsOf(url); return e ? `${e.org}/${e.site}` : null; }; const prSite = (pr) => /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/\d+$/.exec(pr || '')?.[1] || null;
  if (spaces.size && typeof store?.list === 'function') for (const name of await store.list('')) { if (!spaceOfKey(name, spaces, store.lossy)) continue; const fam = familyOf(name); if (!['variants', 'threads', 'views'].includes(fam)) continue; const v = await store.get(name).catch(() => null);
    for (const x of Array.isArray(v) ? v : []) { if (!x || typeof x !== 'object') continue;
      if (fam === 'variants') { const urls = (x.variants || []).filter((m) => m && !m.draft && typeof m.url === 'string'); for (const m of urls) doc(m.url, x.output === 'changed-page' ? 'version' : 'variant', m.savedAt || x.at, m.via); const site = siteOf(urls[0]?.url || x.version?.url) || prSite(x.pr);
        if (x.branch) branch(site, x.branch, x.pr, 'variants', x.at); if (x.version?.branch) { branch(siteOf(x.version.url) || x.version.site || site, x.version.branch, null, 'version', x.version.at); if (x.version.url) doc(x.version.url, 'version', x.version.at, x.version.via); } }
      else if (fam === 'threads') for (const e of x.entries || []) { const w = e?.newPage?.written; if (!w?.url) continue; doc(w.url, 'new-page', w.at, w.via); if (w.branch) branch(siteOf(w.url), w.branch, null, 'new-page', w.at); }
      else if (x.eds?.status === 'done' && x.eds.url) { doc(x.eds.url, 'version', x.eds.at); if (x.eds.branch) branch(siteOf(x.eds.url) || x.eds.site, x.eds.branch, null, 'version', x.eds.at); } } }
  // a block's code (its branch and pull request are in the person's record of the save)
  const mem = memoryFor(ctx); if (mem.db) { const mine = await mem.mine().catch(() => null); for (const r of mine?.records || []) { const d = r.data; if (!d || d.step !== 'save') continue;
    const b = d.ref?.branch || /its code on (sl-[A-Za-z0-9._-]+)/.exec((d.changes || []).map((c) => c.why || '').join(' '))?.[1]; if (!b) continue; const site = d.ref?.repo || prSite(d.ref?.pr) || (/^[a-z0-9-]+--([a-z0-9-]+)--([a-z0-9-]+)\./.exec(r.site || '') ? r.site.replace(/^[a-z0-9-]+--([a-z0-9-]+)--([a-z0-9-]+)\..*$/, '$2/$1') : null);
    branch(site, b, d.ref?.pr || null, d.action || 'block', d.at || r.at); } }
  return { sites: [...sites.values()].map((s) => ({ site: s.site, documents: [...s.documents.values()], branches: [...s.branches.values()] })).filter((s) => s.documents.length || s.branches.length).sort((a, b) => a.site.localeCompare(b.site)) }; }

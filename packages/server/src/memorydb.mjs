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
// Where the memory lives (docs/MEMORY.md, "Storage"): what each thread decided (records), the pages of a site the memory has seen, the
// findings a page's evidence gave (findings.mjs) and the intents a run answered, each owned by the person signed in, in a database a host
// gives as ctx.db (a Worker's D1 binding, SL_MEMORY; on a Node host a SQLite file beside the state, db-node.mjs). Rows per site and per
// person, written one at a time (two replies at once never lose one), queried across pages.
//   owner   whose a row is: 'p:<person>' (personOf: the IMS user id, else the email; for a named IMS environment, realm:<realm>: before it)
//           when someone is signed in, else 's:<space>' (the browser's space, as before sign-in existed). A space's rows, and its records kept
//           under the old keys, go to the first person who signs in on that browser (spaces: the claim), never to anyone after.
//   space   on every row, the browser it was written in: the threads and versions stay there (the store), and a record is read with them.
// Without a database (ctx.db absent) the same calls read and write the keys of before (decisions:<page>, sitepages:<site>, one value
// each, per space), so a host without one works as it always did. With one, a key of before is read once, copied in (imported), and
// never read again; the keys are left as they were.
// memoryFor(ctx) → { owner, ready, decisions, saveDecision, dropDecision, clearDecisions, notePage, sitePages, findings, saveFindings,
// intents, saveIntent, saveRecord, records, mine, forget, access, saveAccess, siteItems, saveSiteItem, dropSiteItem, shareRecord, sharedRecords,
// tasteSignals, saveSignals, dropSignals, tasteDecisions, decideTaste, dropTaste, editPref } (taste: taste.mjs, the person's own on every site);
// mine and forget only with a database (null without). memoryWith({ db, store, person, space }) is the same for a host that has no request (the
// engine's recall).
// The site's memory (sitememory.mjs) is here too: a person's GitHub access to a repository as this server last checked it (access), what is
// agreed for a site (site items: its rules and preferences, the site's, not a person's) and the records of a person that are the site's
// (shareRecord: written while they had access; sharedRecords reads them for everyone working on the site).
// Records of every action (records.mjs) are rows of records too, next to the comments' (action comment); records() reads both for a site.
import { asRecord } from './records.mjs';

const now = () => new Date().toISOString();
const clip = (s, n = 400) => String(s ?? '').slice(0, n);
export const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS people (person TEXT PRIMARY KEY, email TEXT, name TEXT, first_at TEXT, last_at TEXT)',
  'CREATE TABLE IF NOT EXISTS spaces (space TEXT PRIMARY KEY, owner TEXT NOT NULL, at TEXT)',
  'CREATE TABLE IF NOT EXISTS imported (key TEXT PRIMARY KEY, owner TEXT NOT NULL, at TEXT)',
  'CREATE TABLE IF NOT EXISTS records (owner TEXT NOT NULL, id TEXT NOT NULL, space TEXT NOT NULL DEFAULT \'\', site TEXT, page TEXT, thread TEXT, block TEXT, action TEXT NOT NULL, at TEXT, data TEXT NOT NULL, PRIMARY KEY (owner, id))',
  'CREATE INDEX IF NOT EXISTS records_page ON records(owner, page, action)',
  'CREATE INDEX IF NOT EXISTS records_site ON records(site, block)',
  'CREATE TABLE IF NOT EXISTS pages (owner TEXT NOT NULL, site TEXT NOT NULL, page TEXT NOT NULL, space TEXT NOT NULL DEFAULT \'\', url TEXT, name TEXT, at TEXT, PRIMARY KEY (owner, site, page, space))',
  'CREATE TABLE IF NOT EXISTS findings (owner TEXT NOT NULL, id TEXT NOT NULL, space TEXT NOT NULL DEFAULT \'\', site TEXT, page TEXT, block TEXT, kind TEXT, source TEXT, strength TEXT, share REAL, ord INTEGER, at TEXT, data TEXT NOT NULL, PRIMARY KEY (owner, id))',
  'CREATE INDEX IF NOT EXISTS findings_page ON findings(owner, page, source)',
  'CREATE INDEX IF NOT EXISTS findings_site ON findings(site, block, kind)',
  'CREATE TABLE IF NOT EXISTS intents (owner TEXT NOT NULL, id TEXT NOT NULL, space TEXT NOT NULL DEFAULT \'\', site TEXT, page TEXT, block TEXT, status TEXT, source TEXT, at TEXT, data TEXT NOT NULL, PRIMARY KEY (owner, id))',
  'CREATE INDEX IF NOT EXISTS intents_page ON intents(owner, page)',
  // the site's memory (sitememory.mjs): who has GitHub access to a site's repository (this server's own check, kept a while), what is agreed
  // for a site (its rules and preferences, one row each), and which of a person's records are the site's (written while they had access)
  'CREATE TABLE IF NOT EXISTS access (owner TEXT NOT NULL, repo TEXT NOT NULL, push INTEGER NOT NULL, at TEXT, PRIMARY KEY (owner, repo))',
  // why a check answered no (the token could not push, could not see the repository, was refused, or none came), so what is said of it is
  // what was checked; a table of its own: a database made before it gets it without a change to the one above
  'CREATE TABLE IF NOT EXISTS access_why (owner TEXT NOT NULL, repo TEXT NOT NULL, why TEXT, PRIMARY KEY (owner, repo))',
  'CREATE TABLE IF NOT EXISTS site_items (site TEXT NOT NULL, id TEXT NOT NULL, kind TEXT, status TEXT, by TEXT, at TEXT, data TEXT NOT NULL, PRIMARY KEY (site, id))',
  'CREATE TABLE IF NOT EXISTS site_records (owner TEXT NOT NULL, id TEXT NOT NULL, site TEXT NOT NULL, at TEXT, PRIMARY KEY (owner, id))',
  'CREATE INDEX IF NOT EXISTS site_records_site ON site_records(site, at)',
  // taste (taste.mjs): a person's signals (what they did that says something of their taste), and what they decided about a tendency
  'CREATE TABLE IF NOT EXISTS taste_signals (owner TEXT NOT NULL, id TEXT NOT NULL, trait TEXT NOT NULL, block TEXT, site TEXT, page TEXT, polarity INTEGER NOT NULL, at TEXT, data TEXT NOT NULL, PRIMARY KEY (owner, id))',
  'CREATE TABLE IF NOT EXISTS taste (owner TEXT NOT NULL, key TEXT NOT NULL, status TEXT NOT NULL, at TEXT, data TEXT NOT NULL, PRIMARY KEY (owner, key))',
];
// the tables a person's rows are in (what they see, export and delete)
const OWNED = ['records', 'pages', 'findings', 'intents'];
// a person's own rows that are not about one page (their taste): claimed with a browser's space, seen, exported and deleted with everything
const OWNED_TOO = ['site_records', 'taste_signals', 'taste'];

// who a request's memory belongs to: the signed-in person (their IMS id, else their email, cut to 120), else nobody (''). A person of a named
// IMS environment (realm: forwardedAuth gives one only of REALM's shape) is realm:<realm>:<id>, the id cut as before and nothing else
// counted: the same id or email in another environment, or in none, is someone else (nothing promises that two environments' user ids
// differ). A realm that is there (neither undefined nor null) and not of that shape is a TypeError: an auth of someone's own can give any
// value, and the request fails plainly rather than name one person as another ('', 0 or false are not "none"). A person without a realm is
// named as before, except when their id, after any leading colons, begins realm:, a realm and a colon: then a colon goes in front. A
// realm's person's name begins realm:<realm>: with no colon before it; any other name begins with a colon or not so: the two never meet,
// whatever an id holds. No IMS user id or email address begins so, nor an id another auth gives as <word>:<id> with any other word, so
// nobody else's name changes (every key kept stays theirs). This is the only place a person's name is made: nothing else in the core builds
// a person's key on its own (ownerOf takes this)
export const REALM = /^[a-z0-9-]{1,32}$/; // a realm's shape: what forwardedAuth gives and personOf takes (docs/security.md, "Signing people in")
const REALM_NAMED = /^:*realm:[a-z0-9-]{1,32}:/;
const NOT_A_REALM = 'A person\'s realm names the IMS environment they signed in at: 1 to 32 of a-z 0-9 -, or none (undefined or null). This sign-in gave another value.';
export const personOf = (user) => { const realm = user?.realm; if (realm != null && (typeof realm !== 'string' || !REALM.test(realm))) throw new TypeError(NOT_A_REALM);
  const id = !user || user.via === 'anonymous' ? '' : user.userId || user.email || ''; if (!id) return '';
  return realm != null ? `realm:${realm}:${clip(id, 120)}` : `${REALM_NAMED.test(id) ? ':' : ''}${clip(id, 120)}`; };
export const ownerOf = (person, space) => (person ? `p:${person}` : `s:${space || ''}`);
// the keys of before (one value per page, per space)
const sp = (p, space) => (space ? `${p}:${space}` : p);
export const decisionsKey = (pid, space) => `decisions:${sp(pid, space)}`;
export const sitePagesKey = (site, space) => `sitepages:${space ? `${site}:${space}` : site}`;
const findingsKey = (pid, space) => `findings:${sp(pid, space)}`;
// the records of every action without a database: one list per site (else per page), per space, newest last
export const recordsKey = (site, space) => `records:${space ? `${site}:${space}` : site}`;
const intentsKey = (pid, space) => `intents:${sp(pid, space)}`;
// the site's memory without a database: a person's access to a repository, a site's items, a site's shared records
const accessKey = (owner, repo) => `access:${owner}:${repo}`;
export const siteItemsKey = (site) => `siteitems:${site}`;
const siteRecordsKey = (site) => `siterecords:${site}`;
const tasteKeyOf = (owner) => `taste:${owner}`;

// the memory of this request (one per ctx): the database's when the host gives one, else the store's
export function memoryFor(ctx) {
  if (ctx.memory) return ctx.memory;
  const person = personOf(ctx.user); const space = ctx.space || '';
  ctx.memory = ctx.db ? sqlMemory(ctx.db, ctx.store, { person, space, user: ctx.user }) : kvMemory(ctx.store, { person, space });
  return ctx.memory;
}
// the memory of someone known by their person id and space, outside a request (the engine's host, for recall)
export const memoryWith = ({ db = null, store, person = '', space = '' }) => (db ? sqlMemory(db, store, { person, space }) : kvMemory(store, { person, space }));
// the comments' records of a site's pages, read as records (records.mjs asRecord)
const commentRows = (pid, all) => Object.values(all || {}).filter((r) => r?.threadId).map((r) => asRecord({ action: 'comment', page: pid, data: r }));

// a source's findings for a page take the place of the ones it gave before: those of the source kinds it replaces, only of the finding kinds
// it gives (kinds) and of its own source ids (sourceIds) when it says them, so friction or an evidence skill never wipes the data view's
const replaced = (f, { replace = [], kinds = null, sourceIds = null }) => replace.includes(f.source?.kind) && (!kinds?.length || kinds.includes(f.kind)) && (!sourceIds?.length || sourceIds.includes(f.source?.id));

// ---------- without a database: the keys of before ----------
export function kvMemory(store, { person = '', space = '' } = {}) {
  const get = async (k, empty) => (await store.get(k)) || empty;
  return { owner: ownerOf(person, space), space, db: false, ready: Promise.resolve(),
    decisions: (pid) => get(decisionsKey(pid, space), {}),
    // read again just before writing: another thread's record may have landed meanwhile
    async saveDecision(pid, { rec }) { const k = decisionsKey(pid, space); const all = await get(k, {}); all[rec.threadId] = rec; await store.put(k, all); },
    async dropDecision(pid, threadId) { const k = decisionsKey(pid, space); const all = await get(k, {}); if (all[threadId]) { delete all[threadId]; await store.put(k, all); } },
    clearDecisions: (pid) => store.put(decisionsKey(pid, space), null),
    // the site's pages, as far as the memory has seen them (a page joins when a record is first written there)
    async notePage(site, entry) { const k = sitePagesKey(site, space); const list = await get(k, []); const i = list.findIndex((p) => p.pid === entry.pid);
      if (i >= 0 && list[i].url === entry.url) return; if (i >= 0) list[i] = entry; else list.push(entry); await store.put(k, list.slice(-40)); },
    sitePages: async (site) => (await get(sitePagesKey(site, space), [])).map((p) => ({ ...p, space })),
    findings: (pid) => get(findingsKey(pid, space), []),
    async saveFindings(pid, { replace = [], kinds = null, sourceIds = null, list = [] }) { const k = findingsKey(pid, space); const kept = (await get(k, [])).filter((f) => !replaced(f, { replace, kinds, sourceIds })); await store.put(k, [...kept, ...list].slice(-120)); },
    intents: (pid) => get(intentsKey(pid, space), []),
    async saveIntent(pid, intent) { const k = intentsKey(pid, space); const list = (await get(k, [])).filter((x) => x.id !== intent.id); list.push(intent); await store.put(k, list.slice(-40)); },
    // an action's record (records.mjs), kept in its site's list; records(): the site's (or the pages') records and the comments of its pages
    async saveRecord(pid, rec) { const k = recordsKey(rec.scope?.site || `page:${pid}`, space); const all = await get(k, []); all.push({ ...rec, scope: { ...rec.scope, page: rec.scope?.page || pid } }); await store.put(k, all.slice(-300)); },
    async records({ site = null, pages = [] } = {}) { const pg = [...new Set(pages)].slice(0, 40);
      const acts = (await Promise.all([...(site ? [recordsKey(site, space)] : []), ...pg.map((p) => recordsKey(`page:${p}`, space))].map((k) => get(k, [])))).flat();
      const said = (await Promise.all(pg.map(async (p) => commentRows(p, await get(decisionsKey(p, space), {}))))).flat();
      return [...acts, ...said].sort((a, b) => String(b.at).localeCompare(String(a.at))); },
    mine: async () => null, forget: async () => null,
    // the site's memory, per site (one value each): who has access (per owner and repository), the site's items, its shared records (copies)
    access: (repo) => store.get(accessKey(ownerOf(person, space), repo)),
    saveAccess: (repo, push, why = '') => store.put(accessKey(ownerOf(person, space), repo), { push: !!push, at: new Date().toISOString(), ...(!push && why ? { why: clip(why, 40) } : {}) }),
    siteItems: (site) => get(siteItemsKey(site), []),
    async saveSiteItem(site, item) { const k = siteItemsKey(site); const list = (await get(k, [])).filter((x) => x.id !== item.id); list.push(item); await store.put(k, list.slice(-200)); },
    async dropSiteItem(site, id) { const k = siteItemsKey(site); const list = await get(k, []); const left = list.filter((x) => x.id !== id); if (left.length !== list.length) await store.put(k, left); return list.length - left.length; },
    async shareRecord(site, rec) { const k = siteRecordsKey(site); const list = await get(k, []); if (list.some((x) => x.owner === ownerOf(person, space) && x.rec?.id === rec.id)) return; list.push({ owner: ownerOf(person, space), rec }); await store.put(k, list.slice(-300)); },
    async sharedRecords(site, { others = true, limit = 200 } = {}) { const me = ownerOf(person, space); return (await get(siteRecordsKey(site), [])).filter((x) => x?.rec && (!others || x.owner !== me)).map((x) => ({ ...x.rec, by: x.owner })).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, limit); },
    // taste, one value per owner: its signals (the last 500) and decisions
    tasteSignals: async () => (await get(tasteKeyOf(ownerOf(person, space)), {})).signals || [],
    async saveSignals(list) { if (!list.length) return; const k = tasteKeyOf(ownerOf(person, space)); const v = await get(k, {}); const ids = new Set(list.map((x) => x.id)); v.signals = [...(v.signals || []).filter((x) => !ids.has(x.id)), ...list].slice(-500); await store.put(k, v); },
    // the signals of one action in the place of the ones it gave before, in one write (a Worker's store takes one a second for a key); none when there is nothing to change
    async replaceSignals(prefix, list = []) { const k = tasteKeyOf(ownerOf(person, space)); const v = await get(k, {}); const ids = new Set(list.map((x) => x.id)); const left = (v.signals || []).filter((x) => !x.id.startsWith(prefix) && !ids.has(x.id));
      if (!list.length && left.length === (v.signals || []).length) return; v.signals = [...left, ...list].slice(-500); await store.put(k, v); },
    async dropSignals({ prefix = null, trait = null, block } = {}) { const k = tasteKeyOf(ownerOf(person, space)); const v = await get(k, {}); v.signals = (v.signals || []).filter((x) => !(prefix ? x.id.startsWith(prefix) : trait && x.trait === trait && (x.block || null) === (block || null))); await store.put(k, v); },
    tasteDecisions: async () => (await get(tasteKeyOf(ownerOf(person, space)), {})).decisions || [],
    async decideTaste(d) { const k = tasteKeyOf(ownerOf(person, space)); const v = await get(k, {}); v.decisions = [...(v.decisions || []).filter((x) => x.key !== d.key), d]; await store.put(k, v); },
    async dropTaste(key) { const k = tasteKeyOf(ownerOf(person, space)); const v = await get(k, {}); v.decisions = (v.decisions || []).filter((x) => x.key !== key); await store.put(k, v); },
    editPref: async () => null };
}

// ---------- with a database ----------
const schemas = new WeakMap(); // a database's tables, made once per process (or Worker isolate)
const ensure = (db) => { if (!schemas.has(db)) schemas.set(db, db.batch(SCHEMA.map((s) => db.prepare(s))).catch((e) => { schemas.delete(db); throw e; })); return schemas.get(db); };
const claims = new WeakMap(); // per database: space → owner, once the claim is known, and the people already noted (this process)
const cacheOf = (db) => { if (!claims.has(db)) claims.set(db, { spaces: new Map(), people: new Set(), seen: new Map() }); return claims.get(db); };
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
const rows = async (q) => ((await q.all())?.results || []);

// who a person is and which browsers are theirs, deleted (retention.mjs forgetEverything, once their rows are): their name and email, the
// claims of their browsers' spaces, the marks of the keys of before that were copied in. → { rows, spaces }
export async function dropPerson(db, person) { await ensure(db); const owner = ownerOf(person, ''); const q = (sql, ...a) => db.prepare(sql).bind(...a);
  const spaces = (await rows(q('SELECT space FROM spaces WHERE owner = ?', owner))).map((r) => r.space);
  const out = await db.batch([q('DELETE FROM people WHERE person = ?', person), q("DELETE FROM spaces WHERE owner = ? AND space LIKE '%:me~%'", owner), q('UPDATE spaces SET owner = ?, at = NULL WHERE owner = ?', TAKEN, owner), q('DELETE FROM imported WHERE owner = ?', owner)]);
  const cache = cacheOf(db); cache.people.delete(person); for (const sp of spaces) { cache.spaces.delete(sp); cache.seen.delete(sp); }
  return { rows: out.reduce((a, r) => a + Number(r?.meta?.changes || 0), 0), spaces: spaces.length }; }

// Whose a browser's space is, for a request (site-access.mjs spaceFor): the first person's who used it, claimed here when nobody has it,
// before the request reads or keeps anything. → the owner. What this process learned holds a minute (seen), so a claim given back in
// another process (dropPerson) is seen; when the database cannot be asked, what was last learned stands. A name once claimed is never
// given to anyone else: when its person deletes everything of theirs (dropPerson) its row stays, owned by nobody (TAKEN), and the names
// the server gave that person behind other people's spaces (<name>:<their own id>) go
const CLAIM_FRESH = 60e3;
export const TAKEN = '-';
// who has a space, as the database has it (nothing is claimed): the owner, TAKEN, or null when nobody ever had it
export async function spaceHolder(db, space, at = Date.now()) { if (!db || !space) return null; const cache = cacheOf(db); const had = cache.seen.get(space); if (had && at - had.at < CLAIM_FRESH) return had.owner;
  try { await ensure(db); const got = (await db.prepare('SELECT owner FROM spaces WHERE space = ?').bind(space).first())?.owner || null; if (cache.seen.size > 5000) cache.seen.clear(); if (got) cache.seen.set(space, { owner: got, at }); return got; }
  catch (e) { if (had) return had.owner; throw e; } }
export async function spaceOwner(db, person, space, at = Date.now()) { if (!db || !person || !space) return null; const cache = cacheOf(db); const had = cache.seen.get(space); if (had && at - had.at < CLAIM_FRESH) return had.owner;
  try { await ensure(db); await db.prepare('INSERT INTO spaces (space, owner, at) VALUES (?, ?, ?) ON CONFLICT(space) DO NOTHING').bind(space, ownerOf(person, ''), now()).run();
    const got = (await db.prepare('SELECT owner FROM spaces WHERE space = ?').bind(space).first())?.owner || null; if (cache.seen.size > 5000) cache.seen.clear(); if (got) cache.seen.set(space, { owner: got, at }); return got; }
  catch (e) { if (had) return had.owner; throw e; } }

export function sqlMemory(db, store, { person = '', space = '', user = null } = {}) {
  const owner = ownerOf(person, space); const q = (sql, ...a) => db.prepare(sql).bind(...a); const cache = cacheOf(db);
  // the person, noted once; a space is claimed by the first person signed in on it, and its rows of before sign-in become theirs
  const ready = (async () => { await ensure(db); const at = now();
    if (person && user && !cache.people.has(person)) { // (a host outside a request, memoryWith, knows only the id: the person's row stays as it is)
      await q('INSERT INTO people (person, email, name, first_at, last_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(person) DO UPDATE SET email = excluded.email, name = excluded.name, last_at = excluded.last_at',
      person, clip(user?.email, 200), clip(user?.name, 120), at, at).run(); cache.people.add(person); }
    if (!person || !space || cache.spaces.get(space) === owner) return; const was = ownerOf('', space);
    await q('INSERT INTO spaces (space, owner, at) VALUES (?, ?, ?) ON CONFLICT(space) DO NOTHING', space, owner, at).run();
    const got = (await q('SELECT owner FROM spaces WHERE space = ?', space).first())?.owner; if (got) cache.spaces.set(space, got); if (got !== owner) return;
    await db.batch([...[...OWNED, ...OWNED_TOO].flatMap((t) => [q(`UPDATE OR IGNORE ${t} SET owner = ? WHERE owner = ?`, owner, was), q(`DELETE FROM ${t} WHERE owner = ?`, was)]),
      q('UPDATE imported SET owner = ? WHERE owner = ?', owner, was)]); })();
  // a key of before, copied in once: only by the person who claimed its space (or, signed out, while nobody has)
  const mayImport = async () => { if (person && !space) return false; const c = cache.spaces.get(space) ?? (await q('SELECT owner FROM spaces WHERE space = ?', space).first())?.owner;
    return person ? c === owner : !c; };
  const imported = new Set();
  async function importKey(key, toRows) { await ready; if (imported.has(key)) return; imported.add(key);
    if (await q('SELECT 1 AS x FROM imported WHERE key = ?', key).first()) return; if (!(await mayImport())) return;
    const v = await store.get(key).catch(() => null);
    await db.batch([...(v ? toRows(v) : []), q('INSERT INTO imported (key, owner, at) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING', key, owner, now())]); }
  const recordRow = (pid, site, rec, conflict) => q(`INSERT INTO records (owner, id, space, site, page, thread, block, action, at, data) VALUES (?, ?, ?, ?, ?, ?, ?, 'comment', ?, ?)
    ON CONFLICT(owner, id) DO ${conflict ? 'UPDATE SET space = excluded.space, site = COALESCE(excluded.site, records.site), block = excluded.block, at = excluded.at, data = excluded.data' : 'NOTHING'}`,
  owner, `r_${clip(rec.threadId, 80)}`, space, site || null, pid, clip(rec.threadId, 80), rec.block || null, rec.at || now(), JSON.stringify(rec));
  const decisionsIn = (pid) => importKey(decisionsKey(pid, space), (all) => Object.values(all).filter((r) => r?.threadId).map((r) => recordRow(pid, null, r, false)));
  const pageRow = (site, e, at) => q(`INSERT INTO pages (owner, site, page, space, url, name, at) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(owner, site, page, space) DO UPDATE SET url = excluded.url, name = excluded.name WHERE pages.url IS NOT excluded.url`, owner, site, clip(e.pid, 200), space, clip(e.url, 400), clip(e.name, 120), at);
  const pagesIn = (site) => importKey(sitePagesKey(site, space), (list) => (Array.isArray(list) ? list : []).filter((p) => p?.pid)
    .map((p, i) => pageRow(site, p, new Date(Date.parse('2000-01-01T00:00:00Z') + i * 1000).toISOString()))); // the order they were seen in, before any seen from now
  const findingRow = (pid, site, f, ord, at) => q('INSERT INTO findings (owner, id, space, site, page, block, kind, source, strength, share, ord, at, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(owner, id) DO UPDATE SET space = excluded.space, ord = excluded.ord, at = excluded.at, data = excluded.data',
    owner, f.id, space, site || null, pid || null, f.where?.block || null, f.kind, f.source?.kind || null, f.strength || null, f.who?.share ?? null, ord, at, JSON.stringify(f));
  const dataOf = (list) => list.map((r) => parse(r.data)).filter(Boolean);

  return { owner, space, db: true, ready,
    async decisions(pid) { await decisionsIn(pid); const out = {}; for (const r of dataOf(await rows(q('SELECT data FROM records WHERE owner = ? AND page = ? AND action = \'comment\' ORDER BY at', owner, pid)))) out[r.threadId] = r; return out; },
    async saveDecision(pid, { site, rec }) { await decisionsIn(pid); await recordRow(pid, site, rec, true).run(); },
    async dropDecision(pid, threadId) { await decisionsIn(pid); await q('DELETE FROM records WHERE owner = ? AND id = ?', owner, `r_${clip(threadId, 80)}`).run(); },
    async clearDecisions(pid) { await decisionsIn(pid); await q('DELETE FROM records WHERE owner = ? AND page = ? AND action = \'comment\'', owner, pid).run(); },
    async notePage(site, entry) { await pagesIn(site); await pageRow(site, entry, now()).run(); },
    async sitePages(site) { await pagesIn(site); return (await rows(q('SELECT page, url, name, space FROM pages WHERE owner = ? AND site = ? ORDER BY at DESC LIMIT 40', owner, site))).reverse().map((r) => ({ pid: r.page, url: r.url, name: r.name, space: r.space })); },
    async findings(pid) { await ready; return dataOf(await rows(q('SELECT data FROM findings WHERE owner = ? AND page = ? ORDER BY at, ord', owner, pid))); },
    // a source's findings for the page take the place of the ones it gave before (replace: the source kinds they replace)
    async saveFindings(pid, { site, replace = [], kinds = null, sourceIds = null, list = [] }) { await ready; const at = now();
      const only = `${kinds?.length ? ` AND kind IN (${kinds.map(() => '?').join(', ')})` : ''}${sourceIds?.length ? ` AND json_extract(data, '$.source.id') IN (${sourceIds.map(() => '?').join(', ')})` : ''}`;
      await db.batch([...replace.map((k) => q(`DELETE FROM findings WHERE owner = ? AND page = ? AND source = ?${only}`, owner, pid, k, ...(kinds?.length ? kinds : []), ...(sourceIds?.length ? sourceIds : []))), ...list.map((f, i) => findingRow(pid, site, f, i, at))]); },
    async intents(pid) { await ready; return dataOf(await rows(q('SELECT data FROM intents WHERE owner = ? AND page = ? ORDER BY at', owner, pid))); },
    async saveIntent(pid, intent, { site } = {}) { await ready;
      await q('INSERT INTO intents (owner, id, space, site, page, block, status, source, at, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(owner, id) DO UPDATE SET status = excluded.status, at = excluded.at, data = excluded.data',
        owner, intent.id, space, site || null, pid || null, intent.where?.block || null, intent.status, intent.source, now(), JSON.stringify(intent)).run(); },
    // an action's record (records.mjs): a row of its own, never rewritten (a record is history; a change's status now is its last record's)
    async saveRecord(pid, rec) { await ready; const block = rec.scope?.block || rec.changes?.find((c) => c.block)?.block || null;
      await q('INSERT INTO records (owner, id, space, site, page, thread, block, action, at, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(owner, id) DO NOTHING',
        owner, rec.id, space, rec.scope?.site || null, pid || null, rec.ref?.thread || null, block, rec.action, rec.at || now(), JSON.stringify({ ...rec, scope: { ...rec.scope, page: rec.scope?.page || pid } })).run(); },
    // this person's records on a site (or on its pages, for the comments of before that have no site), every action, newest first
    async records({ site = null, pages = [], limit = 400 } = {}) { await ready; const pg = [...new Set(pages)].slice(0, 40); await Promise.all(pg.map((p) => decisionsIn(p)));
      if (!site && !pg.length) return [];
      const where = [site ? 'site = ?' : null, pg.length ? `page IN (${pg.map(() => '?').join(', ')})` : null].filter(Boolean).join(' OR ');
      const got = await rows(q(`SELECT action, page, block, at, data FROM records WHERE owner = ? AND (${where}) ORDER BY at DESC LIMIT ?`, owner, ...(site ? [site] : []), ...pg, limit));
      return got.map((r) => { const d = parse(r.data); return !d ? null : r.action === 'comment' ? asRecord({ ...r, data: d }) : d; }).filter(Boolean); },
    // everything of theirs (see and export): the person, the browsers they claimed, and every row they own, its data as kept
    async mine() { await ready; const [who, spaces, pages, records, findings, intents, access, signals, taste] = await Promise.all([person ? q('SELECT person, email, name, first_at, last_at FROM people WHERE person = ?', person).first() : null,
      rows(q('SELECT space, at FROM spaces WHERE owner = ?', owner)), rows(q('SELECT site, page, url, name, space, at FROM pages WHERE owner = ? ORDER BY at', owner)),
      rows(q('SELECT id, site, page, thread, block, action, at, data FROM records WHERE owner = ? ORDER BY at', owner)), rows(q('SELECT id, site, page, at, data FROM findings WHERE owner = ? ORDER BY at, ord', owner)),
      rows(q('SELECT id, site, page, status, at, data FROM intents WHERE owner = ? ORDER BY at', owner)), rows(q('SELECT a.repo AS repo, a.push AS push, a.at AS at, w.why AS why FROM access a LEFT JOIN access_why w ON w.owner = a.owner AND w.repo = a.repo WHERE a.owner = ? ORDER BY a.at', owner)),
      rows(q('SELECT data FROM taste_signals WHERE owner = ? ORDER BY at', owner)), rows(q('SELECT data FROM taste WHERE owner = ? ORDER BY at', owner))]);
      const withData = (list) => list.map(({ data, ...r }) => ({ ...r, data: parse(data) }));
      return { owner, person: who || (person ? { person } : null), spaces, pages, records: withData(records), findings: withData(findings), intents: withData(intents), access: access.map(({ why, ...a }) => ({ ...a, push: !!a.push, ...(!a.push && why ? { why } : {}) })), taste: { signals: dataOf(signals), decisions: dataOf(taste) } }; },
    // delete: everything (all: true), one page's, or one row (kind: record | finding | intent, id); the keys of before they came from are
    // emptied too, and stay marked as copied, so nothing comes back
    async forget({ all = false, page = null, kind = null, id = null } = {}) { await ready; const TABLE = { record: 'records', finding: 'findings', intent: 'intents' };
      let stmts = []; let keys = [];
      if (all) { stmts = OWNED.map((t) => q(`DELETE FROM ${t} WHERE owner = ?`, owner)); keys = (await rows(q('SELECT key FROM imported WHERE owner = ?', owner))).map((r) => r.key); }
      else if (page) { stmts = OWNED.map((t) => q(`DELETE FROM ${t} WHERE owner = ? AND page = ?`, owner, page)); keys = (await rows(q('SELECT key FROM imported WHERE owner = ? AND key LIKE ?', owner, `decisions:${page}%`))).map((r) => r.key).filter((k) => k === `decisions:${page}` || k.startsWith(`decisions:${page}:`)); }
      else if (TABLE[kind] && id) stmts = [q(`DELETE FROM ${TABLE[kind]} WHERE owner = ? AND id = ?`, owner, clip(id, 120))];
      else return { error: 'Say what to forget: all, a page, or a record, finding or intent by its id.' };
      if (all) stmts.push(...OWNED_TOO.map((t) => q(`DELETE FROM ${t} WHERE owner = ?`, owner)), q('DELETE FROM access WHERE owner = ?', owner), q('DELETE FROM access_why WHERE owner = ?', owner));
      const out = await db.batch(stmts); for (const k of keys) await (typeof store.delete === 'function' ? store.delete(k) : store.put(k, null));
      return { deleted: out.reduce((a, r) => a + Number(r?.meta?.changes || 0), 0), keys: keys.length }; },
    // ---------- the site's memory (sitememory.mjs) ----------
    // this person's GitHub access to a repository, as this server last checked it ({ push, at, why: the reason of a no }), else null
    async access(repo) { await ready; const r = await q('SELECT a.push AS push, a.at AS at, w.why AS why FROM access a LEFT JOIN access_why w ON w.owner = a.owner AND w.repo = a.repo WHERE a.owner = ? AND a.repo = ?', owner, repo).first(); return r ? { push: !!r.push, at: r.at, ...(!r.push && r.why ? { why: r.why } : {}) } : null; },
    async saveAccess(repo, push, why = '') { await ready; await db.batch([q('INSERT INTO access (owner, repo, push, at) VALUES (?, ?, ?, ?) ON CONFLICT(owner, repo) DO UPDATE SET push = excluded.push, at = excluded.at', owner, repo, push ? 1 : 0, now()),
      !push && why ? q('INSERT INTO access_why (owner, repo, why) VALUES (?, ?, ?) ON CONFLICT(owner, repo) DO UPDATE SET why = excluded.why', owner, repo, clip(why, 40)) : q('DELETE FROM access_why WHERE owner = ? AND repo = ?', owner, repo)]); },
    // what is agreed for a site: its items, oldest first (they are the site's: nobody's own memory, never deleted with a person's)
    async siteItems(site) { await ready; return dataOf(await rows(q('SELECT data FROM site_items WHERE site = ? ORDER BY at', site))); },
    async saveSiteItem(site, item) { await ready; await q('INSERT INTO site_items (site, id, kind, status, by, at, data) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(site, id) DO UPDATE SET kind = excluded.kind, status = excluded.status, data = excluded.data',
      site, item.id, item.kind, item.status || null, item.by?.owner || null, item.at || now(), JSON.stringify(item)).run(); },
    async dropSiteItem(site, id) { await ready; const r = await q('DELETE FROM site_items WHERE site = ? AND id = ?', site, String(id).slice(0, 60)).run(); return Number(r?.meta?.changes || 0); },
    // a record of this person's is the site's too (written while they had access to it): one row naming it; the record itself stays theirs
    async shareRecord(site, rec) { await ready; await q('INSERT INTO site_records (owner, id, site, at) VALUES (?, ?, ?, ?) ON CONFLICT(owner, id) DO NOTHING', owner, rec.id, site, rec.at || now()).run(); },
    // the site's records, newest first, each with whose it is (by): others' only (others: true, for this person's brief), or everyone's
    async sharedRecords(site, { others = true, limit = 200 } = {}) { await ready;
      const got = await rows(q(`SELECT r.owner AS owner, r.data AS data FROM site_records s JOIN records r ON r.owner = s.owner AND r.id = s.id WHERE s.site = ?${others ? ' AND s.owner != ?' : ''} ORDER BY s.at DESC LIMIT ?`, site, ...(others ? [owner] : []), limit));
      return got.map((r) => { const d = parse(r.data); return d ? { ...d, by: r.owner } : null; }).filter(Boolean); },
    // ---------- taste (taste.mjs): this person's own, on every site ----------
    async tasteSignals() { await ready; return dataOf(await rows(q('SELECT data FROM taste_signals WHERE owner = ? ORDER BY at DESC LIMIT 2000', owner))); },
    async saveSignals(list) { await ready; if (!list.length) return; await db.batch(list.map((x) => q('INSERT INTO taste_signals (owner, id, trait, block, site, page, polarity, at, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(owner, id) DO UPDATE SET at = excluded.at, data = excluded.data',
      owner, x.id, x.trait, x.block, x.site, x.page, x.polarity, x.at, JSON.stringify(x)))); },
    // signals taken back: those of one source (an edit undone: its ids' prefix) or of one tendency (trait and block)
    async replaceSignals(prefix, list = []) { await this.dropSignals({ prefix }); await this.saveSignals(list); },
    async dropSignals({ prefix = null, trait = null, block } = {}) { await ready; if (prefix) return q('DELETE FROM taste_signals WHERE owner = ? AND substr(id, 1, ?) = ?', owner, prefix.length, prefix).run();
      if (trait) return q(`DELETE FROM taste_signals WHERE owner = ? AND trait = ? AND ${block ? 'block = ?' : 'block IS NULL'}`, owner, trait, ...(block ? [block] : [])).run(); return null; },
    async tasteDecisions() { await ready; return dataOf(await rows(q('SELECT data FROM taste WHERE owner = ? ORDER BY at', owner))); },
    async decideTaste(d) { await ready; await q('INSERT INTO taste (owner, key, status, at, data) VALUES (?, ?, ?, ?, ?) ON CONFLICT(owner, key) DO UPDATE SET status = excluded.status, at = excluded.at, data = excluded.data', owner, d.key, d.status, d.at, JSON.stringify(d)).run(); },
    async dropTaste(key) { await ready; await q('DELETE FROM taste WHERE owner = ? AND key = ?', owner, key).run(); },
    // one of the person's own preferences or things ruled out, in a record of theirs, reworded (to) or taken out (to: null); the record stays
    async editPref({ record, kind, says, to = null }) { await ready; const r = await q('SELECT data FROM records WHERE owner = ? AND id = ?', owner, String(record).slice(0, 120)).first(); const d = r && parse(r.data); if (!d) return 0;
      const field = kind === 'ruled-out' ? 'ruledOut' : 'prefs'; const low = (x) => String(x || '').toLowerCase().trim(); const list = Array.isArray(d[field]) ? d[field] : []; const i = list.findIndex((x) => low(x) === low(says)); if (i < 0) return 0;
      if (to == null) list.splice(i, 1); else list[i] = to; d[field] = list; await q('UPDATE records SET data = ? WHERE owner = ? AND id = ?', JSON.stringify(d), owner, String(record).slice(0, 120)).run(); return 1; } };
}

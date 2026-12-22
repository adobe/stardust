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
// The site's design system: its design/ folder as the stardust skills write it (DESIGN.md, PRODUCT.md, context.json, tokens/tokens.json,
// components/<block>.json and .md), read from a source, parsed into a pack, cached by the folder's tree SHA, and chosen per task for the
// model. A source is { id, sha(), files() }: GitHub with the designer's own token (the request's; never kept), a folder on disk for
// local work, or a design/ folder uploaded in Stardust for the site (kept in its store, read by everyone on the site). Without a source Stardust works as before, without the design system.
import { edsOf } from './eds-url.mjs';
import { parsePack, uploadOf, PACK_V } from './design-pack.mjs';
// the pack itself (parsing, what the model gets, shapes and roles, an upload checked): plain JavaScript, shared with the extension
export * from './design-pack.mjs';

// GitHub, with the designer's token (design-github.mjs: plain, also run by the extension with its own token)
import { githubSource } from './design-github.mjs';
export { githubSource };

// A folder on disk (the Node host only, for local work): its SHA is a hash of its files, so an edit is read again.
export function folderSource(dir) {
  const read = async () => { const fs = await import('node:fs/promises'); const path = await import('node:path'); const out = new Map();
    const walk = async (d, at) => { let list = []; try { list = await fs.readdir(d, { withFileTypes: true }); } catch { return; }
      for (const e of list) { const p = at ? `${at}/${e.name}` : e.name; if (e.isDirectory()) await walk(path.join(d, e.name), p); else if (/\.(md|json|js)$/.test(e.name)) out.set(p, await fs.readFile(path.join(d, e.name), 'utf8')); } };
    await walk(dir, ''); return out; };
  let last = null;
  return { id: `dir:${dir}`, async sha() { last = await read(); if (!last.size) return null; const { createHash } = await import('node:crypto'); const h = createHash('sha1');
    for (const [k, v] of [...last].sort()) h.update(`${k}\0${v}\0`); return h.digest('hex'); }, async files() { return last || read(); } };
}

// A design/ folder uploaded in Stardust for a site (design/upload): kept in Stardust's own store for the site, so everyone working on it
// reads it, whatever their access to the site's repository. Its SHA is a hash of its files.
export const uploadKey = (site) => `designup:${site}`;
// (own: the one this person uploaded themselves, kept in their own store: read where the site has none shared, and cached there too)
export function storedSource(ctx, site, { store = ctx.store, own = false } = {}) { let rec;
  const load = async () => { if (rec === undefined) rec = (await store.get(uploadKey(site))) || null; return rec; };
  return { id: `up:${site}`, kind: 'upload', ...(own ? { own: true, store } : {}), async sha() { return (await load())?.sha || null; }, async files() { return new Map(Object.entries((await load())?.files || {})); } }; }
// The site's design/ as the creator's browser read it from the repository with the extension's own GitHub token (design/read): its files
// checked as an upload is (uploadOf) and parsed here, the pack cached under the hash of those files (never under the repository's tree SHA,
// which no token resolved here), and the site's last read (per ref) pointing at it: { tree: the repository's tree SHA, sha: the files' hash, by,
// at }. Read for a week after: a run without a token on the server still has the design system (BROWSER.md, "The design system").
export const browserKey = (site, ref) => `designbr:${site}@${ref}`;
export const BROWSER_DAYS = 7;
export function browserSource(ctx, site, ref) { let rec;
  const load = async () => { if (rec === undefined) { const r = (await ctx.store.get(browserKey(site, ref))) || null; rec = r && Date.now() - Date.parse(r.at) < BROWSER_DAYS * 864e5 ? r : null; } return rec; };
  return { id: `br:${site}`, kind: 'browser', async sha() { return (await load())?.sha || null; },
    // (its files are kept with it since the redesign project copies them into a draft; a read from before has none)
    async files() { const f = (await load())?.sha ? await ctx.store.get(browserFilesKey(rec.sha)) : null; if (f) return new Map(Object.entries(f));
      throw Object.assign(new Error('The design system the browser read is no longer kept: open the page again.'), { code: 'browser' }); } }; }
export const browserFilesKey = (sha) => `designfiles:${sha}`;
// what the browser sends (design/read): the files of the tree it read, kept as the site's read; { sha, counts } or { error }
export async function keepBrowserRead(ctx, site, ref, { tree, files, by }) {
  const parses = (t) => { try { JSON.parse(t); return true; } catch { return false; } }; // (a file of the repository's that does not parse is left out, not the whole read)
  const got = await uploadOf(Object.fromEntries(Object.entries(files && typeof files === 'object' ? files : {}).filter(([p, t]) => typeof t === 'string' && (!/\.json$/i.test(p) || parses(t))))); if (got.error) return got; const key = `design:br:${site}@${got.sha}`;
  if ((await ctx.store.get(key))?.v !== PACK_V) await ctx.store.put(key, parsePack(new Map(Object.entries(got.files)), got.sha));
  if (!(await ctx.store.get(browserFilesKey(got.sha)))) await ctx.store.put(browserFilesKey(got.sha), got.files);
  await ctx.store.put(browserKey(site, ref), { tree: String(tree || '').slice(0, 64), sha: got.sha, by: String(by || '').slice(0, 80), at: new Date().toISOString() }); return { sha: got.sha, counts: got.counts }; }
// the first source that has a design/ (the site's repository, else the one uploaded); a refusal of the first is the answer only when
// nothing was uploaded
function firstOf(a, b) { let used = a; return { get id() { return used.id; }, get kind() { return used.kind; }, get own() { return used.own; }, get store() { return used.store; },
  async sha() { let fail = null; try { const s = await a.sha(); if (s) return s; } catch (e) { fail = e; } used = b; const s = await b.sha(); if (!s && fail) throw fail; return s; }, files: () => used.files(), twin: (sha) => (used.twin ? used.twin(sha) : null) }; }
// Where a page's design system is read from: a folder named for its site (SL_DESIGN_DIRS, local work), else its repository on GitHub with
// the designer's token, else (no token here) what the creator's browser last read from it, else the one uploaded for the site. The repo is the page's org/site unless SL_DESIGN_REPOS maps it; the ref is the
// page's branch (so an sl-* page reads its own branch's design).
export function sourceFor(ctx, url, token) {
  const e = edsOf(url); if (!e) return null; const site = `${e.org}/${e.site}`; const json = (v) => { try { return JSON.parse(v || '{}'); } catch { return {}; } };
  const dirs = json(ctx.env?.SL_DESIGN_DIRS); const dir = dirs[`${site}@${e.ref}`] || dirs[site]; if (dir) return folderSource(dir);
  // the one uploaded for the site, shared by the people who can read it; else the one this person uploaded themselves (ctx.ownStore: theirs
  // only, never another person's, and nothing becomes shared by reading it)
  const shared = ctx.store ? storedSource(ctx, site) : null; const mine = ctx.ownStore ? storedSource(ctx, site, { store: ctx.ownStore, own: true }) : null; const up = shared && mine ? firstOf(shared, mine) : shared;
  // no token here: what the creator's browser read from the repository, else the one uploaded
  if (!token) { const br = ctx.store ? browserSource(ctx, site, e.ref) : null; const src = br && up ? firstOf(br, up) : br || up; return src ? Object.assign(src, { noToken: true }) : null; } const repo = json(ctx.env?.SL_DESIGN_REPOS)[site] || site; const gf = ctx.designFetch ? { fetch: ctx.designFetch } : {}; const gh = Object.assign(githubSource({ token, repo, ref: e.ref, ...gf }), { kind: 'repo' }); // (designFetch: a test's GitHub)
  // the browser already read this ref's design/: the one call above still resolves its tree SHA (and proves the token), but when that is the
  // tree the browser read, its pack is used rather than reading every file again (BROWSER.md, step 7)
  if (ctx.store) { const br = browserSource(ctx, site, e.ref); gh.twin = async (sha) => { if (!(await br.sha())) return null; const rec = await ctx.store.get(browserKey(site, e.ref));
    if (!rec || rec.tree !== sha) return null; const key = `design:br:${site}@${rec.sha}`; const pack = await ctx.store.get(key); return pack?.v === PACK_V ? { key, pack } : null; }; }
  // a repository with no design/: the one uploaded. A repository that could not be read with this token (GitHub refuses the token, does
  // not show it the repository, or did not answer): what Stardust has without it, the repository's own first (what the creator's browser
  // last read, what was last read here), then the one uploaded, then the repository as anyone reads it when the token was refused
  return Object.assign(gh, { none: up, last: ctx.store ? lastKey(site, e.ref) : null,
    instead: (code) => [ctx.store ? browserSource(ctx, site, e.ref) : null, ctx.store ? keptSource(ctx, site, e.ref) : null, up, code === 'token' ? publicSource({ repo, ref: e.ref, ...gf }) : null].filter(Boolean) });
}
// The last pack read from a site's repository with a token (per ref): its key and tree, so a run whose token GitHub refuses later still
// has the design system. Written when a read's tree is not the one kept.
export const lastKey = (site, ref) => `designlast:${site}@${ref}`;
export function keptSource(ctx, site, ref) { let rec;
  const load = async () => { if (rec === undefined) rec = (await ctx.store.get(lastKey(site, ref))) || null; return rec; };
  return { id: `last:${site}`, kind: 'kept', async sha() { return (await load())?.sha || null; },
    async twin() { const r = await load(); const pack = r?.key ? await ctx.store.get(r.key) : null; return pack?.v === PACK_V ? { key: r.key, pack, at: r.at } : null; },
    async files() { throw Object.assign(new Error('The design system read before is no longer kept.'), { code: 'kept' }); } }; }
// A public repository's design/ read without a token (GitHub's REST API and its raw files): only when the person's token was refused, since
// GitHub answers few such calls an hour. A private repository answers 404: null, as no design/.
export function publicSource({ repo, ref, fetch: f = globalThis.fetch }) { let tree = null; const api = 'https://api.github.com'; const h = { accept: 'application/vnd.github+json', 'user-agent': 'stardust' };
  const get = async (u) => { const r = await f(u, { headers: h, signal: AbortSignal.timeout(8000) }); if (r.status === 404) return null; if (!r.ok) throw Object.assign(new Error(`GitHub answered ${r.status}`), { code: 'github' }); return r.json(); };
  const sha = async () => { if (tree) return tree; const root = await get(`${api}/repos/${repo}/git/trees/${encodeURIComponent(ref)}`); tree = (root?.tree || []).find((x) => x.path === 'design' && x.type === 'tree')?.sha || null; return tree; };
  return { id: `pub:${repo}`, kind: 'public', sha,
    async files() { const t = await sha(); const list = t ? await get(`${api}/repos/${repo}/git/trees/${t}?recursive=1`) : null; const out = new Map();
      const paths = (list?.tree || []).filter((x) => x.type === 'blob' && /\.(md|json|js)$/.test(x.path) && (x.size || 0) < 400000).map((x) => x.path).slice(0, 160);
      for (let i = 0; i < paths.length; i += 8) await Promise.all(paths.slice(i, i + 8).map(async (p) => { const r = await f(`https://raw.githubusercontent.com/${repo}/${encodeURIComponent(ref)}/design/${p.split('/').map(encodeURIComponent).join('/')}`, { signal: AbortSignal.timeout(8000) }); if (r.ok) out.set(p, await r.text()); }));
      if (!out.size) throw Object.assign(new Error('The public repository\'s design/ could not be read.'), { code: 'github' }); return out; } }; }

// The pack, from the cache when the folder's SHA is there (shared, but only reached through a SHA the designer's own token resolved).
// { state: 'read' | 'none' (no design/) | 'no-source' | 'error', pack?, sha?, error?, code? }; read with `instead` when the repository
// could not be read with the token that came and Stardust followed what it had without it: { code: token | repo | github, error, of: the
// kind of source used (browser, kept, upload, public), at? }
async function readOf(ctx, source) {
  let sha; try { sha = await source.sha(); } catch (e) { return { state: 'error', error: e.message, code: e.code || 'error' }; }
  if (!sha) return { state: source.noToken ? 'no-source' : 'none' };
  const from = source.kind || 'folder'; const twin = source.twin ? await Promise.resolve(source.twin(sha)).catch(() => null) : null; if (twin) return { state: 'read', from, sha, key: twin.key, pack: twin.pack, via: from === 'kept' ? 'kept' : 'browser', ...(twin.at ? { at: twin.at } : {}) };
  // (the person's own upload, read after its hash: parsed and kept in their own store, never the site's)
  const own = source.own && source.store ? { own: true } : {}; const st = own.own ? source.store : ctx.store;
  const key = `design:${source.id}@${sha}`; const had = await st.get(key); if (had?.v === PACK_V) return { state: 'read', from, sha, key, pack: had, ...own };
  let files; try { files = await source.files(); } catch (e) { return { state: 'error', error: e.message, code: e.code || 'error' }; }
  // (the files' text is kept beside the pack, by the same SHA: the foundation's view reads it from there, never the folder again: sourceTexts)
  const pack = parsePack(files, sha); await st.put(key, pack); await keepTexts(st, key, files); return { state: 'read', from, sha, key, pack, ...own };
}
// The folder's files as text, kept beside the parsed pack under the same source and SHA (designtexts:<source>@<sha>), so a view that needs
// the files as written (the foundation: a reference in DESIGN.md's front matter is not in the pack) reads them once for a SHA. A folder of
// more than 4 MB of text is not kept: it is read each time, as before.
const TEXTS_MAX = 4e6;
export const textsKey = (packKey) => `designtexts:${String(packKey || '').replace(/^design:/, '')}`;
async function keepTexts(st, packKey, files) { try { const obj = Object.fromEntries([...files].filter(([, t]) => typeof t === 'string')); let n = 0; for (const t of Object.values(obj)) n += t.length;
  if (n <= TEXTS_MAX) await st.put(textsKey(packKey), { files: obj, at: new Date().toISOString() }); } catch { /* the pack stands */ } }
// sourceTexts(ctx, source, ds): the files of the design system designOf just read (ds: its answer for this same source), as { sha, files:
// Map } or null. From the store when kept (no call to the source at all); else read once, from the source the pack came from, and kept.
// A person's own upload keeps to their own store, as its pack does. The SHA is the one designOf resolved: it is not asked for again.
export async function sourceTexts(ctx, source, ds) {
  if (!source || ds?.state !== 'read' || !ds.key) return null; const st = ds.own && ctx.ownStore ? ctx.ownStore : ctx.store; const key = textsKey(ds.key);
  const had = st ? await Promise.resolve(st.get(key)).catch(() => null) : null; if (had?.files && typeof had.files === 'object') return { sha: ds.sha, files: new Map(Object.entries(had.files)) };
  // (what the creator's browser read is kept with its own files, under their hash)
  const br = /^design:br:.+@([0-9a-f]+)$/.exec(ds.key); if (br && ctx.store) { const f = await Promise.resolve(ctx.store.get(browserFilesKey(br[1]))).catch(() => null); if (f && typeof f === 'object') return { sha: ds.sha, files: new Map(Object.entries(f)) }; }
  // the source the pack was read from: the one asked (its repository, a folder, what was uploaded), else the upload a repository with no
  // design/ falls back to; read otherwise (a read that went another way) as sourceFiles reads, and kept only when it is the same SHA
  const direct = ds.instead || ds.via ? null : ds.from === (source.kind || 'folder') ? source : ds.from === 'upload' && source.none ? source.none : null;
  let got = null; if (direct) { try { got = { sha: ds.sha, files: await direct.files() }; } catch { got = null; } } if (!got) got = await sourceFiles(ctx, source);
  if (got && st && String(got.sha) === String(ds.sha)) await keepTexts(st, ds.key, got.files);
  return got;
}
export async function designOf(ctx, source) {
  if (!source) return { state: 'no-source' };
  const first = await readOf(ctx, source);
  if (first.state === 'read') { if (source.last && first.from === 'repo') { try { const had = await ctx.store.get(source.last); if (had?.sha !== first.sha || had?.key !== first.key) await ctx.store.put(source.last, { key: first.key, sha: first.sha, at: new Date().toISOString() }); } catch { /* the read stands */ } } return first; }
  if (first.state === 'none' && source.none) { const up = await readOf(ctx, source.none); return up.state === 'read' ? up : first; }
  if (first.state !== 'error' || !source.instead) return first;
  for (const alt of source.instead(first.code)) { const r = await readOf(ctx, alt).catch(() => null); if (r?.state === 'read') return { ...r, instead: { code: first.code, error: first.error, of: alt.kind, ...(r.at ? { at: r.at } : {}) } }; }
  return first;
}
// The files themselves (a redesign's draft starts from them), from the same places in the same order: { sha, files: Map, instead? } or null
// when there is no design/ anywhere; throws what the repository's read threw when nothing else has the files
export async function sourceFiles(ctx, source) {
  if (!source) return null; let fail = null;
  try { const sha = await source.sha(); if (sha) return { sha, files: await source.files() }; if (source.none) { const u = await source.none.sha(); if (u) return { sha: u, files: await source.none.files() }; } return null; } catch (e) { fail = e; }
  for (const alt of source.instead ? source.instead(fail.code) : []) { try { const sha = await alt.sha(); if (sha) return { sha, files: await alt.files(), instead: { code: fail.code, error: fail.message, of: alt.kind } }; } catch { /* the next one */ } }
  throw fail;
}
// What a run or a view says when the site's design system was not read from its repository with the token that came: what GitHub
// answered about that token (never about the person's account), what Stardust follows instead, and where the token is replaced. null when
// there is nothing to say (read as asked; no design/; no token: the caller's own words)
const TOKEN_FIX = "Replace the token in the extension's options (GitHub: Replace).";
export function designNote(ds, { made = 'This' } = {}) {
  const code = ds?.instead?.code || (ds?.state === 'error' ? ds.code : null); if (!code) return null;
  const why = code === 'token' ? 'GitHub does not accept the GitHub token the extension has (it has expired or was revoked)'
    : code === 'repo' ? "The GitHub token the extension has cannot read this site's repository (it may not be authorised for the organisation, or it is limited to other repositories)"
      : `The site's design system could not be read from GitHub just now (${String(ds.instead?.error || ds.error || 'an error').slice(0, 120)})`;
  const fix = code === 'token' || code === 'repo' ? ` ${TOKEN_FIX}` : '';
  if (ds.state !== 'read') return `${why}: ${made} is made without the site's design system.${fix}`;
  const day = (x) => { try { return new Date(x).toISOString().slice(0, 10); } catch { return ''; } };
  const used = { browser: 'the design system as your browser last read it from the repository', kept: `the design system as it was last read from the repository${ds.instead.at && day(ds.instead.at) ? ` (${day(ds.instead.at)})` : ''}`, upload: 'the design system uploaded for the site', public: 'the design system as the public repository shows it' }[ds.instead.of] || 'the design system it has';
  return `${why}: Stardust follows ${used}.${fix}`;
}
// the run's event for it (the overlay says it once): state, the tree it read, and the note above when there is one
export const designEvent = (ds, o) => { const note = designNote(ds, o); return { type: 'design', state: ds.state, ...(ds.sha ? { sha: ds.sha.slice(0, 7) } : {}), ...(ds.code ? { code: ds.code } : {}), ...(ds.instead ? { instead: ds.instead.of, code: ds.instead.code } : {}), ...(note ? { note } : {}) }; };

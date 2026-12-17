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
export function storedSource(ctx, site) { let rec;
  const load = async () => { if (rec === undefined) rec = (await ctx.store.get(uploadKey(site))) || null; return rec; };
  return { id: `up:${site}`, kind: 'upload', async sha() { return (await load())?.sha || null; }, async files() { return new Map(Object.entries((await load())?.files || {})); } }; }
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
function firstOf(a, b) { let used = a; return { get id() { return used.id; }, get kind() { return used.kind; },
  async sha() { let fail = null; try { const s = await a.sha(); if (s) return s; } catch (e) { fail = e; } used = b; const s = await b.sha(); if (!s && fail) throw fail; return s; }, files: () => used.files(), twin: (sha) => (used.twin ? used.twin(sha) : null) }; }
// Where a page's design system is read from: a folder named for its site (SL_DESIGN_DIRS, local work), else its repository on GitHub with
// the designer's token, else (no token here) what the creator's browser last read from it, else the one uploaded for the site. The repo is the page's org/site unless SL_DESIGN_REPOS maps it; the ref is the
// page's branch (so an sl-* page reads its own branch's design).
export function sourceFor(ctx, url, token) {
  const e = edsOf(url); if (!e) return null; const site = `${e.org}/${e.site}`; const json = (v) => { try { return JSON.parse(v || '{}'); } catch { return {}; } };
  const dirs = json(ctx.env?.SL_DESIGN_DIRS); const dir = dirs[`${site}@${e.ref}`] || dirs[site]; if (dir) return folderSource(dir);
  const up = ctx.store ? storedSource(ctx, site) : null;
  // no token here: what the creator's browser read from the repository, else the one uploaded
  if (!token) { const br = ctx.store ? browserSource(ctx, site, e.ref) : null; const src = br && up ? firstOf(br, up) : br || up; return src ? Object.assign(src, { noToken: true }) : null; } const repo = json(ctx.env?.SL_DESIGN_REPOS)[site] || site; const gh = Object.assign(githubSource({ token, repo, ref: e.ref }), { kind: 'repo' });
  // the browser already read this ref's design/: the one call above still resolves its tree SHA (and proves the token), but when that is the
  // tree the browser read, its pack is used rather than reading every file again (BROWSER.md, step 7)
  if (ctx.store) { const br = browserSource(ctx, site, e.ref); gh.twin = async (sha) => { if (!(await br.sha())) return null; const rec = await ctx.store.get(browserKey(site, e.ref));
    if (!rec || rec.tree !== sha) return null; const key = `design:br:${site}@${rec.sha}`; const pack = await ctx.store.get(key); return pack?.v === PACK_V ? { key, pack } : null; }; }
  return up ? firstOf(gh, up) : gh;
}

// The pack, from the cache when the folder's SHA is there (shared, but only reached through a SHA the designer's own token resolved).
// { state: 'read' | 'none' (no design/) | 'no-source' | 'error', pack?, sha?, error? }
export async function designOf(ctx, source) {
  if (!source) return { state: 'no-source' };
  let sha; try { sha = await source.sha(); } catch (e) { return { state: 'error', error: e.message, code: e.code || 'error' }; }
  if (!sha) return { state: source.noToken ? 'no-source' : 'none' };
  const from = source.kind || 'folder'; const twin = source.twin ? await Promise.resolve(source.twin(sha)).catch(() => null) : null; if (twin) return { state: 'read', from, sha, key: twin.key, pack: twin.pack, via: 'browser' };
  const key = `design:${source.id}@${sha}`; const had = await ctx.store.get(key); if (had?.v === PACK_V) return { state: 'read', from, sha, key, pack: had };
  let files; try { files = await source.files(); } catch (e) { return { state: 'error', error: e.message, code: e.code || 'error' }; }
  const pack = parsePack(files, sha); await ctx.store.put(key, pack); return { state: 'read', from, sha, key, pack };
}


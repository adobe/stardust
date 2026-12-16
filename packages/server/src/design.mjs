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
import { parsePack, PACK_V } from './design-pack.mjs';
// the pack itself (parsing, what the model gets, shapes and roles, an upload checked): plain JavaScript, shared with the extension
export * from './design-pack.mjs';

const GQL = 'https://api.github.com/graphql';
const BLOB = '... on Blob { text byteSize isBinary }';
// design/ three levels deep (design/components/<block>.json, design/tokens/tokens.json, design/checks/<block>.spec.js)
const ENTRIES = `entries { name type object { ${BLOB} ... on Tree { entries { name type object { ${BLOB} ... on Tree { entries { name type object { ${BLOB} } } } } } } } }`;

// GitHub, with the designer's token: one call resolves design/ at the ref to its tree SHA (which also proves the token can read the repo),
// a second reads every file when the SHA is not cached yet. A token GitHub refuses, a repo it cannot see, or no design/ answer null.
export function githubSource({ token, repo, ref, fetch: f = globalThis.fetch }) {
  const [owner, name] = String(repo).split('/');
  const ask = async (fields) => { const r = await f(GQL, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'stardust' },
    body: JSON.stringify({ query: `query($o:String!,$n:String!,$e:String!){repository(owner:$o,name:$n){object(expression:$e){... on Tree { oid ${fields} }}}}`, variables: { o: owner, n: name, e: `${ref}:design` } }) });
    if (r.status === 401) throw Object.assign(new Error('GitHub does not accept this token'), { code: 'token' });
    const j = await r.json().catch(() => null); if (!r.ok || j?.errors?.length) { const m = j?.errors?.[0]?.message || `GitHub answered ${r.status}`; throw Object.assign(new Error(m), { code: /could not resolve|not found/i.test(m) ? 'repo' : 'github' }); }
    return j?.data?.repository?.object || null; };
  return { id: `gh:${repo}`, repo, ref,
    async sha() { return (await ask(''))?.oid || null; },
    async files() { const tree = await ask(ENTRIES); const out = new Map(); const walk = (t, at) => { for (const e of t?.entries || []) { const p = at ? `${at}/${e.name}` : e.name;
      if (e.type === 'tree') walk(e.object, p); else if (e.type === 'blob' && !e.object?.isBinary && typeof e.object?.text === 'string') out.set(p, e.object.text); } };
      walk(tree, ''); return out; } };
}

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
// the first source that has a design/ (the site's repository, else the one uploaded); a refusal of the first is the answer only when
// nothing was uploaded
function firstOf(a, b) { let used = a; return { get id() { return used.id; }, get kind() { return used.kind; },
  async sha() { let fail = null; try { const s = await a.sha(); if (s) return s; } catch (e) { fail = e; } used = b; const s = await b.sha(); if (!s && fail) throw fail; return s; }, files: () => used.files() }; }
// Where a page's design system is read from: a folder named for its site (SL_DESIGN_DIRS, local work), else its repository on GitHub with
// the designer's token, else the one uploaded for the site. The repo is the page's org/site unless SL_DESIGN_REPOS maps it; the ref is the
// page's branch (so an sl-* page reads its own branch's design).
export function sourceFor(ctx, url, token) {
  const e = edsOf(url); if (!e) return null; const site = `${e.org}/${e.site}`; const json = (v) => { try { return JSON.parse(v || '{}'); } catch { return {}; } };
  const dirs = json(ctx.env?.SL_DESIGN_DIRS); const dir = dirs[`${site}@${e.ref}`] || dirs[site]; if (dir) return folderSource(dir);
  const up = ctx.store ? storedSource(ctx, site) : null;
  if (!token) return up ? Object.assign(up, { noToken: true }) : null; const repo = json(ctx.env?.SL_DESIGN_REPOS)[site] || site; const gh = Object.assign(githubSource({ token, repo, ref: e.ref }), { kind: 'repo' });
  return up ? firstOf(gh, up) : gh;
}

// The pack, from the cache when the folder's SHA is there (shared, but only reached through a SHA the designer's own token resolved).
// { state: 'read' | 'none' (no design/) | 'no-source' | 'error', pack?, sha?, error? }
export async function designOf(ctx, source) {
  if (!source) return { state: 'no-source' };
  let sha; try { sha = await source.sha(); } catch (e) { return { state: 'error', error: e.message, code: e.code || 'error' }; }
  if (!sha) return { state: source.noToken ? 'no-source' : 'none' };
  const from = source.kind || 'folder'; const key = `design:${source.id}@${sha}`; const had = await ctx.store.get(key); if (had?.v === PACK_V) return { state: 'read', from, sha, key, pack: had };
  let files; try { files = await source.files(); } catch (e) { return { state: 'error', error: e.message, code: e.code || 'error' }; }
  const pack = parsePack(files, sha); await ctx.store.put(key, pack); return { state: 'read', from, sha, key, pack };
}


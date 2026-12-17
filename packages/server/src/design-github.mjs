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
// The site's design/ folder read from its GitHub repository with a token: one call resolves design/ at the ref to its tree SHA (which also
// proves the token can read the repo), a second reads every file when the SHA is not cached yet. A token GitHub refuses, a repo it cannot
// see, or no design/ answer null. Plain JavaScript: the server reads with the token a request carries (design.mjs), the extension's background
// with the GitHub token the extension holds (BROWSER.md, "The design system"), and sends the files.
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


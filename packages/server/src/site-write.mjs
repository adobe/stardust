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
// Writing a page and its code to the site, as both paths do it (docs/WRITES.md): the extension's background with the person's own tokens,
// and the server where there is no extension, or the extension has no token. DA keeps the documents (previewed, never published); a branch
// of the site's repository keeps the new code (its new blocks and looks), with a pull request for the site's code owner when it is a set's.
// Plain JavaScript: every request goes through a function the caller hands in (gh, sync), so this module never holds a token. The code a write
// takes from a client is checked here too (change-checks.mjs codeFindings): whoever writes, nothing is written that would run unchecked.
import { codeFindings } from './change-checks.mjs';

export const DA = 'https://admin.da.live'; export const HLX = 'https://admin.hlx.page'; export const GH = 'https://api.github.com';
// the only hosts the person's Adobe token is sent to (DA's and the admin service's), and the one their GitHub token is sent to
export const ADOBE_HOSTS = Object.freeze(['admin.da.live', 'admin.hlx.page']); export const GITHUB_HOST = 'api.github.com';
export const LABEL = 'Stardust Live';
// a page's path in DA: lowercase words joined by hyphens, under the site's folder
export const PAGE_PATH = /^\/[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/;
export const pathOk = (p) => typeof p === 'string' && PAGE_PATH.test(p) && p.length <= 200;
// a document Stardust made: the page's main between an empty header and footer, no script or handler in it
export const docOk = (html) => typeof html === 'string' && html.length <= 400000 && /^<body><header><\/header><main>[\s\S]*<\/main><footer><\/footer><\/body>$/.test(html) && !/<script\b|\son[a-z]+\s*=/i.test(html);

const BLOCK = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/; const LOOK = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
// the slug names the branch; the branch host's first label (<branch>--<site>--<org>) is a DNS label, 63 characters at most
export const slugify = (s, max = 40) => { let v = String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); if (v.length > max) v = v.slice(0, max).replace(/-[^-]*$/, '') || v.slice(0, max); return v.replace(/-+$/, '') || 'version'; };
// a branch of Stardust's: sl-<slug>, sized so the branch host stays a DNS label; a numbered name leaves room for its suffix
export function branchOf(site, name, number = null) { const suffix = number == null ? '' : `-${number}`; const max = Math.min(40, 63 - 3 - 4 - site.site.length - site.org.length - suffix.length);
  const stem = slugify(name, max); if (number != null && (max < 1 || stem.length > max)) return null; const slug = `${stem}${suffix}`; return { slug, branch: `sl-${slug}` }; }
// the name a new page's code or a set's code is kept under: the page's path, and for a set, the set (its branch is branchOf this)
export const setBranch = (path, set) => `${String(path || '').split('/').filter(Boolean).join('-') || 'home'}-${/^set-[a-z0-9]{1,12}$/.test(String(set || '')) ? set : 'variants'}`;
export const pageBranch = (path) => String(path || '').split('/').filter(Boolean).join('-');

// a new block's contract as the design system keeps it: its name the block's, two-space JSON
export const madeContract = (b) => `${JSON.stringify({ $schema: 'https://stardust/schema/component/1', ...b.contract, name: b.name }, null, 2)}\n`;
// New looks, declared in the site's design system with their code: in the block's contract (design/components/<block>.json: name, class,
// what it is for) and its reference document. Only where the contract exists; null when there is nothing to add.
export function declareLooks(text, looks) { let c; try { c = JSON.parse(text); } catch { return null; } if (!c || typeof c !== 'object') return null;
  const have = new Set((Array.isArray(c.looks) ? c.looks : []).flatMap((l) => [l.class, l.name]).filter(Boolean)); const add = looks.filter((l) => !have.has(l.class)); if (!add.length) return null;
  c.looks = [...(Array.isArray(c.looks) ? c.looks : []), ...add.map((l) => ({ name: l.class, class: l.class, ...(l.note ? { description: String(l.note).slice(0, 400) } : {}) }))]; return `${JSON.stringify(c, null, 2)}\n`; }
export function declareLooksMd(text, looks, day) { if (!text) return null; const add = looks.filter((l) => !text.includes(`\`${l.class}\``)); if (!add.length) return null;
  const head = /\n## Looks made in Stardust\n/.test(text) ? '' : '\n## Looks made in Stardust\n\n';
  return `${text.trimEnd()}\n${head}${add.map((l) => `- \`${l.class}\`: ${String(l.note || 'a look made in Stardust').replace(/\s+/g, ' ').slice(0, 400)} (${day})`).join('\n')}\n`; }
// the looks a set may write: a site's block and a class each, their CSS (no script in it), what each is for
export const looksOf = (list) => (Array.isArray(list) ? list : []).filter((l) => BLOCK.test(String(l?.block || '')) && LOOK.test(String(l?.class || '')) && typeof l.css === 'string' && l.css.length <= 40000 && !/<\/?script|expression\s*\(|javascript:/i.test(l.css)).slice(0, 12)
  .map((l) => ({ block: l.block, class: l.class, css: l.css, note: typeof l.note === 'string' ? l.note.slice(0, 400) : '', js: typeof l.js === 'string' && l.js.trim() ? l.js : '' }));
// the new blocks a page or a set may write: a block name, a module and a contract each
export const madeOf = (list) => (Array.isArray(list) ? list : []).slice(0, 12).filter((b) => BLOCK.test(b?.name || '') && typeof b.js === 'string' && b.contract);
// what a write of this code would touch, for the person to confirm before it does (the files it may write; a look whose block has no
// stylesheet or contract is said afterwards, in left)
export function codeFiles({ blocks = [], looks = [] } = {}) { const made = madeOf(blocks); const ls = looksOf(looks); const files = new Set();
  for (const b of made) { files.add(`blocks/${b.name}/${b.name}.js`); if (b.css) files.add(`blocks/${b.name}/${b.name}.css`); files.add(`design/components/${b.name}.json`); if (b.md) files.add(`design/components/${b.name}.md`); }
  for (const l of ls) { files.add(`blocks/${l.block}/${l.block}.css`); files.add(`design/components/${l.block}.json`); files.add(`design/components/${l.block}.md`); }
  return [...files]; }

// A version of a page (a changed page, docs/VERSIONS.md "Versions in EDS"): its branch sl-<slug> and its document in the DA folder /<slug>/,
// the page itself untouched until promoted; it opens at https://sl-<slug>--<site>--<org>.aem.page/<slug>/<the page's path>
export function versionOf(site, name, page) { const b = branchOf(site, name); const doc = !page || page === '/' ? '/index' : String(page).replace(/\.html$/, '').replace(/\/$/, '/index');
  const path = `/${b.slug}${doc}`; return { slug: b.slug, branch: b.branch, path, url: `https://${b.branch}--${site.site}--${site.org}.aem.page${path.replace(/\/index$/, '/')}` }; }

// ---------- DA: documents, their images, the preview ----------
export const IMAGE_EXT = Object.freeze({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' });
export async function sha1(u8) { const d = new Uint8Array(await crypto.subtle.digest('SHA-1', u8)); return [...d].map((b) => b.toString(16).padStart(2, '0')).join(''); }
// an attached image's place in DA: the site's media folder for Stardust, named by its content
export const mediaPath = (folder, sha, type) => `${folder}/media/stardust-live/${String(sha).slice(0, 20)}.${IMAGE_EXT[type] || 'jpg'}`;
export const mediaUrl = (p) => `https://content.da.live${p}`;
// the document with its attached images (attachment:<n>) at their place in DA; an image that could not be written leaves the document
export function placeImages(html, placed) { let doc = String(html); for (const [n, url] of Object.entries(placed || {})) {
  if (url) doc = doc.split(`attachment:${n}`).join(url); else doc = doc.replace(new RegExp(`<img src="attachment:${Number(n)}"[^>]*>`, 'g'), ''); } return doc; }
// a document is previewed on the site's main ref (DA content is the same on every branch); never published
export const previewPath = (site, p) => `/preview/${site.org}/${site.site}/main${p}`;
// where a written page opens: a set's on the page's own address (its login proxy's when it is seen through one), a new page's on the branch
// of its new code when there is one
export const pageUrlOf = (site, p, { own = false, branch = null } = {}) => (own && site.proxy ? `${site.proxy}${p}` : `https://${own ? site.ref : branch || site.ref}--${site.site}--${site.org}.aem.page${p}`);
// a page not previewed is not at its address (the site answers 404): named, with why when the admin service says
export const notPreviewed = (site, p, status) => (status === 403 ? `${p} is in DA but not previewed: your Adobe account may not preview on ${site.org}/${site.site} (it needs the author role in the site's access settings)` : `the preview of ${p}: HTTP ${status}`);

// ---------- GitHub: the code on a branch, the pull request ----------
const fromB64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(String(s || '').replace(/\n/g, '')), (c) => c.charCodeAt(0)));
// a file of the repository at a commit ('' when it is not there); gh(method, path, body) answers GitHub's JSON or throws an error with its status
export async function ghFile(gh, repo, p, ref) { try { const j = await gh('GET', `/repos/${repo}/contents/${p}?ref=${ref}`); return fromB64(j.content || ''); } catch (e) { if (e.status === 404) return ''; throw e; } }
export const MADE_MARK = /\n\nSaved from Stardust Live \(/;
// what a set's or a new page's new code is called in its commit and its pull request
const whatOf = (made, looks) => [made.length ? `new block${made.length === 1 ? '' : 's'} ${made.map((b) => b.name).join(', ')}` : '', looks.length ? `new look${looks.length === 1 ? '' : 's'} ${looks.map((l) => `${l.class} (${l.block})`).join(', ')}` : ''].filter(Boolean).join('; ');

// The code of a new page or a set: one commit on a branch of the page's, from the ref the page was started from (written again whole, from
// that ref, each time: a set written again after a review replaces its branch's commit). With no GitHub (gh null), nothing is written and
// the pieces stay in Stardust, drawn live. sync(branch) asks the admin service to bring the branch's code to its preview (true when it did).
// always: a version of a page (a changed page) gets its branch even with no new code: one commit with the page's code as it is, so the
// version's own address serves it
export async function writeCode({ site, path, branchName, blocks = [], looks = [], gh = null, sync = null, label = LABEL, left = [], files = [], set = false, always = false, day = new Date().toISOString().slice(0, 10) }) {
  const { org, site: repoName } = site; let branch = null;
  const made = madeOf(blocks); looks = looksOf(looks);
  if (!made.length && !looks.length && !always) return { branch, left, files };
  const bad = codeFindings({ blocks: made, looks }); if (bad.length) return { error: `This code cannot be written: ${bad.slice(0, 4).join('; ')}.`, status: 400 };
  if (!gh && !made.length && !looks.length) { left.push('the version\'s branch is not made without your GitHub token: it opens on the page\'s own code'); return { branch, left, files }; }
  if (!gh) { const what = [made.length ? `the new block${made.length === 1 ? '' : 's'} (${made.map((b) => b.name).join(', ')})` : '', looks.length ? `the new look${looks.length === 1 ? '' : 's'} (${looks.map((l) => `${l.class} of ${l.block}`).join(', ')})` : ''].filter(Boolean).join(' and ');
    left.push(`${what} stay${made.length + looks.length === 1 ? 's' : ''} in Stardust, drawn live, until ${made.length + looks.length === 1 ? 'it is' : 'they are'} saved with your GitHub token`); return { branch, left, files }; }
  const repo = `${org}/${repoName}`; branch = branchOf(site, branchName || pageBranch(path)).branch;
  const base = (await gh('GET', `/repos/${repo}/git/ref/heads/${site.ref}`)).object.sha; const baseTree = (await gh('GET', `/repos/${repo}/git/commits/${base}`)).tree.sha;
  const tree = made.flatMap((b) => [{ path: `blocks/${b.name}/${b.name}.js`, content: `${b.js.trimEnd()}\n` }, ...(b.css ? [{ path: `blocks/${b.name}/${b.name}.css`, content: `/* ${label} */\n${b.css.trimEnd()}\n` }] : []),
    { path: `design/components/${b.name}.json`, content: madeContract(b) }, ...(b.md ? [{ path: `design/components/${b.name}.md`, content: `${b.md.trimEnd()}\n` }] : [])]);
  for (const f of tree) { const exists = await gh('GET', `/repos/${repo}/contents/${f.path}?ref=${base}`).then(() => true, (e) => (e.status === 404 ? false : Promise.reject(e))); if (exists) return { error: `The site has ${f.path} already: the new block needs another name.`, status: 409 }; }
  // the new looks: added to their block's own stylesheet, each marked with its class, and declared in the block's contract and its reference
  const byBlock = new Map(); for (const l of looks) byBlock.set(l.block, [...(byBlock.get(l.block) || []), l]);
  for (const [block, ls] of byBlock) { const cssPath = `blocks/${block}/${block}.css`; const cur = await ghFile(gh, repo, cssPath, base);
    if (!cur) { left.push(`the new look${ls.length === 1 ? '' : 's'} of ${block} (${ls.map((l) => l.class).join(', ')}): the site has no ${cssPath} to add ${ls.length === 1 ? 'it' : 'them'} to; drawn live`); continue; }
    tree.push({ path: cssPath, content: `${cur.trimEnd()}\n${ls.map((l) => `\n/* ${label}: the ${l.class} look${l.note ? `, ${l.note.replace(/\*\//g, '* /').replace(/\s+/g, ' ').slice(0, 160)}` : ''} */\n${l.css.trimEnd()}\n`).join('')}` });
    for (const l of ls.filter((x) => x.js)) left.push(`the behaviour of the ${l.class} look stays drawn live: a look's script is not added to ${block}'s code`);
    const json = `design/components/${block}.json`, md = `design/components/${block}.md`; const contract = await ghFile(gh, repo, json, base);
    if (!contract) { left.push(`the new look${ls.length === 1 ? '' : 's'} of ${block}: no contract for ${block} in design/ to declare ${ls.length === 1 ? 'it' : 'them'} in`); continue; }
    const next = declareLooks(contract, ls); if (next) tree.push({ path: json, content: next }); const nextMd = declareLooksMd(await ghFile(gh, repo, md, base), ls, day); if (nextMd) tree.push({ path: md, content: nextMd }); }
  if (!tree.length && !always) return { branch: null, left, files };
  const what = whatOf(made, looks) || 'no new code';
  const t = tree.length ? await gh('POST', `/repos/${repo}/git/trees`, { base_tree: baseTree, tree: tree.map((f) => ({ path: f.path, mode: '100644', type: 'blob', content: f.content })) }) : { sha: baseTree };
  const commit = (await gh('POST', `/repos/${repo}/git/commits`, { message: `${set ? `Page variants ${path.replace(/\/[^/]+$/, '')}` : always ? `A version of ${path}` : `New page ${path}`}: ${what}\n\nSaved from ${LABEL} (${day})`, tree: t.sha, parents: [base] })).sha;
  // a branch of that name is written again only when Stardust made it (its head's message says so)
  try { await gh('POST', `/repos/${repo}/git/refs`, { ref: `refs/heads/${branch}`, sha: commit }); } catch (e) { if (e.status !== 422) throw e;
    const head = (await gh('GET', `/repos/${repo}/git/ref/heads/${branch}`)).object.sha; const msg = (await gh('GET', `/repos/${repo}/git/commits/${head}`)).message || '';
    if (!MADE_MARK.test(msg)) return { error: `The branch ${branch} exists and was not made by ${LABEL}.`, status: 409 }; await gh('PATCH', `/repos/${repo}/git/refs/heads/${branch}`, { sha: commit, force: true }); }
  files.push(...tree.map((f) => f.path));
  // a new branch's code reaches its preview by Code Sync; asked for the whole branch at once (it can be busy: then it comes on its own, in minutes)
  const synced = sync ? await sync(branch).catch(() => false) : false;
  if (!synced && !set) left.push(`the code of ${branch} reaches its preview in a few minutes`);
  return { branch, left, files, what };
}
// A set's code, for the site's code owner to review and merge: one pull request per set (the one there is, when written again)
export async function openPullRequest({ site, path, branch, blocks = [], looks = [], pages = [], gh, label = LABEL, left = [] }) {
  const { org, site: repoName } = site; const repo = `${org}/${repoName}`; const made = madeOf(blocks); const ls = looksOf(looks); const what = whatOf(made, ls); let pr = null;
  const body = `${label} made these for a set of variants of ${path.replace(/\/variants\/.*$/, '') || '/'} (previewed, never published):\n\n${pages.map((p) => `- https://${site.ref}--${repoName}--${org}.aem.page${p}`).join('\n')}\n\n${[...made.map((b) => `- the new block \`${b.name}\`${b.note ? `: ${b.note}` : ''}`), ...ls.map((l) => `- the \`${l.class}\` look of \`${l.block}\`${l.note ? `: ${l.note}` : ''}`)].join('\n')}\n\nUntil this is merged, ${label} draws them live on these pages.`;
  try { pr = (await gh('POST', `/repos/${repo}/pulls`, { title: `Page variants: ${what}`.slice(0, 200), head: branch, base: site.ref, body })).html_url; }
  catch (e) { if (e.status === 422) { const open = await gh('GET', `/repos/${repo}/pulls?head=${org}:${branch}&state=open`).catch(() => []); pr = open?.[0]?.html_url || null; }
    if (!pr) left.push(`the code is on ${branch}; no pull request could be opened for it (${String(e?.message || e).slice(0, 120)})`); }
  return { pr, left };
}

// ---------- the site's rules into its design system (docs/MEMORY.md, "The site's memory") ----------
// A rule agreed for the site goes into the site's design/DESIGN.md, not into a list of preferences: under its Do's and Don'ts, in a part of its
// own ("Agreed in Stardust Live"), each dated, on Stardust's branch sl-design-rules with a pull request for the site's code owner. Rules agreed
// while that pull request is open join it; once it is merged or closed, the branch starts again from the site's ref.
export const DESIGN_MD = 'design/DESIGN.md'; export const RULES_NAME = 'design-rules';
export const RULES_PART = `### Agreed in ${LABEL}`;
// the rules a write may take: one line each, plain words (no heading, list or quote marks), 3 to 300 characters, at most 8, each once
export function rulesOf(list) { const out = new Map(); for (const x of Array.isArray(list) ? list : []) {
  const r = String(x ?? '').replace(/<[^>]*>/g, '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').replace(/^[-*+#>\s]+/, '').replace(/[<>`]/g, '').trim();
  if (r.length >= 3 && r.length <= 300 && !out.has(r.toLowerCase())) out.set(r.toLowerCase(), r); } return [...out.values()].slice(0, 8); }
const DOS = /^##[ \t]+Do['’]?s[ \t]+(?:and|&)[ \t]+Don['’]?ts[ \t]*$/im;
// DESIGN.md with the rules it does not have yet added ({ text, added }), else null: at the end of its Do's and Don'ts part made in Stardust
// (made at the end of its Do's and Don'ts, or the section made at the end of the file when it has none)
export function rulesMd(text, rules, day = new Date().toISOString().slice(0, 10)) {
  const src = String(text || '').replace(/\r\n/g, '\n'); const low = src.toLowerCase(); const add = rulesOf(rules).filter((r) => !low.includes(r.toLowerCase())); if (!add.length) return null;
  const lines = add.map((r) => `- ${r} (${day})`).join('\n'); const m = DOS.exec(src);
  if (!m) return { text: `${src.trimEnd()}\n\n## Do's and Don'ts\n\n${RULES_PART}\n\n${lines}\n`, added: add };
  const from = m.index + m[0].length; const nx = src.slice(from).search(/\n##[ \t]/); const end = nx < 0 ? src.length : from + nx; const section = src.slice(from, end);
  const at = section.indexOf(`\n${RULES_PART}`);
  // the part made in Stardust: its list ends where the next heading of the section starts
  const partEnd = at < 0 ? -1 : (() => { const n = section.slice(at + 1 + RULES_PART.length).search(/\n#{2,3}[ \t]/); return n < 0 ? section.length : at + 1 + RULES_PART.length + n; })();
  const next = at < 0 ? `${section.trimEnd()}\n\n${RULES_PART}\n\n${lines}\n` : `${section.slice(0, partEnd).trimEnd()}\n${lines}\n${section.slice(partEnd)}`;
  const rest = src.slice(end); return { text: `${src.slice(0, from)}${next.replace(/\n*$/, '\n')}${rest ? `\n${rest.replace(/^\n+/, '')}` : ''}`, added: add };
}
// The rules written: one commit on sl-design-rules (on top of it while its pull request is open, else from the site's ref), its pull request
// opened once. { branch, pr, file, added, left } or { error, status }. gh as for writeCode; nothing is written when every rule is there already.
export async function writeRules({ site, rules, gh, label = LABEL, day = new Date().toISOString().slice(0, 10) }) {
  const list = rulesOf(rules); if (!list.length) return { error: 'There is no rule to add.', status: 400 }; if (!gh) return { error: 'Adding a rule to the design system needs your GitHub token.', status: 428 };
  const { org, site: repoName } = site; const repo = `${org}/${repoName}`; const { branch } = branchOf(site, RULES_NAME); const left = [];
  const open = await gh('GET', `/repos/${repo}/pulls?head=${org}:${branch}&state=open`).then((x) => (Array.isArray(x) ? x[0] : null), () => null);
  let head = null; try { head = (await gh('GET', `/repos/${repo}/git/ref/heads/${branch}`)).object.sha; } catch (e) { if (e.status !== 404) throw e; }
  if (head && !MADE_MARK.test((await gh('GET', `/repos/${repo}/git/commits/${head}`)).message || '')) return { error: `The branch ${branch} exists and was not made by ${label}.`, status: 409 };
  const from = head && open ? head : (await gh('GET', `/repos/${repo}/git/ref/heads/${site.ref}`)).object.sha;
  const cur = await ghFile(gh, repo, DESIGN_MD, from); if (!cur) return { error: `The site has no ${DESIGN_MD} yet: its rules stay in its memory until it has a design system.`, status: 409 };
  const next = rulesMd(cur, list, day); if (!next) return { branch: open ? branch : null, pr: open?.html_url || null, file: DESIGN_MD, added: [], left: ['every rule is in the design system already'] };
  const tree = await gh('POST', `/repos/${repo}/git/trees`, { base_tree: (await gh('GET', `/repos/${repo}/git/commits/${from}`)).tree.sha, tree: [{ path: DESIGN_MD, mode: '100644', type: 'blob', content: next.text }] });
  const commit = (await gh('POST', `/repos/${repo}/git/commits`, { message: `Design rules: ${next.added.join('; ')}`.slice(0, 200) + `\n\nSaved from ${label} (${day})`, tree: tree.sha, parents: [from] })).sha;
  if (head) await gh('PATCH', `/repos/${repo}/git/refs/heads/${branch}`, { sha: commit, force: true }); else await gh('POST', `/repos/${repo}/git/refs`, { ref: `refs/heads/${branch}`, sha: commit });
  let pr = open?.html_url || null;
  if (!pr) { const body = `${label}: rules agreed for the site by people with access to it, added to its design system (${DESIGN_MD}, under Do's and Don'ts) so every change follows them:\n\n${next.added.map((r) => `- ${r}`).join('\n')}\n\nMerge to make them the site's rules; until then they wait in Stardust's memory of the site.`;
    try { pr = (await gh('POST', `/repos/${repo}/pulls`, { title: `Design rules: ${next.added.join('; ')}`.slice(0, 200), head: branch, base: site.ref, body })).html_url; }
    catch (e) { left.push(`the rules are on ${branch}; no pull request could be opened for them (${String(e?.message || e).slice(0, 120)})`); } }
  return { branch, pr, file: DESIGN_MD, added: next.added, left };
}

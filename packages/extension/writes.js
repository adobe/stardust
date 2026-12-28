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
// Stardust — the background's write operations (docs/WRITES.md): the site's DA documents and their images, their preview, and the new code of a
// page or a set on a branch of the site's repository with its pull request, written here with the person's own tokens, never in the page.
//   confirmWrites    what the overlay means to write, shown to the person in the extension's own card (a plugin's confirmWrites); a yes gives
//                    a grant: these targets, from this tab, for ten minutes. The plan hands over what each document holds and names its
//                    images; the card is shown a digest of each, and the yes is kept for those digests. No card in this build, no Adobe
//                    token here, or a page off an Edge Delivery site: refused with a code that sends the overlay to the server's path
//   writeImages      the images the plan named into the site's DA media folder (from the Stardust server or the page's own site only), once
//   writeDocument    one document into DA at a path the grant names, with the digest the card was shown, once (a new page's only where
//                    no page is)
//   preview          the documents' preview on the admin service (never published)
//   writeCode        the new blocks and looks on the branch the grant names (sl-…, never the site's own branch), as the server writes them
//   openPullRequest  that branch's pull request for the site's code owner, with the title and the text the card was shown (made from
//                    the pieces the grant's digest pins)
//   writeRules       rules agreed for the site into its design/DESIGN.md, on sl-design-rules with its pull request (kind rules: GitHub only)
//   writeDesign      a redesign's draft design system on its design branch with the approved examples, and its pull request (kind design:
//                    GitHub only; the files the card listed and the pull request's title and text it showed, pinned by their digests)
// and one read, with the same Adobe token and for the tab's site only:
//   listVersions     the page's versions kept among the site's drafts, as DA lists them (the Versions menu)
// A changed page is saved as a version of the page (kind version): its document among the page's versions in the site's drafts
// (/drafts/stardust/<page path>/versions/<slug>) and its branch sl-<slug> (with its new code, else the page's code as it is), the page itself
// untouched; the background names both from the version's name and the page. A set's drafts are its variants, under
// /drafts/stardust/<page path>/variants/<set>/ (site-write.mjs, "Where drafts are kept").
// Each takes the site of the tab that asks (its host: <ref>--<site>--<org>.aem.page), refuses any other, and needs a grant of that tab.
// The tokens: the Adobe token the sign-in kept in chrome.storage.session (memory only, gone when the browser closes), sent to admin.da.live and
// admin.hlx.page only; the GitHub token the person gave the extension, sent to api.github.com only. Both paths run the same code: the
// composition is the server's own (site-write.mjs, copied into ./shared by build.mjs). Answers are results: { error, code } when refused.
import * as shared from './shared/shared.mjs';

const { siteWrite: W, edsUrl: E, changeChecks: C } = shared;
// where the tokens are kept: the Adobe token by the sign-in (chrome.storage.session); the GitHub token where the person gave it
// (chrome.storage.local, as the save card keeps it), or for this browser session only (chrome.storage.session)
export const ADOBE_KEY = 'adobe'; export const GH_KEY = 'gh';
const GRANT_MS = 10 * 60e3; const grantKey = (id) => `wgrant:${id}`;
const NAMES = ['confirmWrites', 'writeImages', 'writeDocument', 'preview', 'writeCode', 'openPullRequest', 'writeRules', 'writeDesign'];
export const WRITE_OPS = new Set(NAMES);
// a refusal, as an answer: its words for the person, its code for the overlay (which goes to the server's path for no_site and no_confirm, and
// offers to sign in again for no_token: the server keeps no Adobe token either)
const refuse = (code, error) => ({ error, code });
// (its words must not begin "Sign in": the overlay takes those for an ended session)
const NO_TOKEN = 'To save, sign in again: Stardust keeps your Adobe sign-in only while the browser is open.';
const hex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
const list = (x, n) => (Array.isArray(x) ? x.slice(0, n) : []);
// the page a set or its code is of: its path, '' for the site's home page; null when it is not a page's path
const baseOf = (p) => { const s = typeof p === 'string' ? p : ''; if (/^\/?$/.test(s)) return ''; return W.pathOk(s) ? s : null; };
const shaOf = async (x) => W.sha1(new TextEncoder().encode(JSON.stringify(x)));
// an image as a plan names it and writeImages takes it: its number in the document and its address
const pictureOf = (im) => [Number(im?.n), String(im?.url || '')];

// (hasUi: whether this build has the new interface's switch, ui.js: only its card says what the page says is in a save)
export function createWrites({ apiBase, session, confirm = null, hasUi = async () => false, fetch: get = (...a) => fetch(...a), now = () => Date.now() }) {
  // ---------- the tokens ----------
  // the Adobe token, while the session it was kept with is the one signed in (the same server, not about to end)
  async function adobeToken() { const a = await session(); if (!a) return null; const { [ADOBE_KEY]: t } = await chrome.storage.session.get(ADOBE_KEY);
    return t?.token && t.api === a.api && Number(t.exp) > now() + 60e3 ? String(t.token) : null; }
  async function ghToken() { const { [GH_KEY]: s } = await chrome.storage.session.get(GH_KEY); if (s?.token) return { token: String(s.token), login: s.login || '' };
    const { [GH_KEY]: l } = await chrome.storage.local.get(GH_KEY); return l?.token ? { token: String(l.token), login: l.login || '' } : null; }
  // the Adobe token goes to DA and the admin service only, over https; nothing of the page's
  async function adobe(url, init = {}) { const u = new URL(url); if (u.protocol !== 'https:' || !W.ADOBE_HOSTS.includes(u.hostname) || u.username || u.password) throw new Error('The Adobe token goes to DA and the admin service only.');
    const token = await adobeToken(); if (!token) throw Object.assign(new Error(NO_TOKEN), { code: 'no_token' });
    return get(u.href, { method: init.method || 'GET', ...(init.body ? { body: init.body } : {}), credentials: 'omit', cache: 'no-store', headers: { authorization: `Bearer ${token}` } }); }
  // the GitHub token goes to GitHub's API only; gh(method, path, body) answers its JSON or throws an error with its status (site-write.mjs's gh)
  const github = (token) => async (method, p, body) => { const u = new URL(`${W.GH}${p}`); if (u.protocol !== 'https:' || u.hostname !== W.GITHUB_HOST || u.username || u.password) throw new Error('The GitHub token goes to GitHub only.');
    const r = await get(u.href, { method, credentials: 'omit', cache: 'no-store', headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(`GitHub ${method} ${u.pathname}: ${r.status} ${j?.message || ''}`.trim()); e.status = r.status; throw e; } return j; };

  // ---------- the site and the grant ----------
  // the tab's site: an Edge Delivery page's host (<ref>--<site>--<org>), its DA folder and repository
  const siteOf = (tab) => { const s = E.edsOf(tab?.url || ''); return s ? { org: s.org, site: s.site, ref: s.ref, ...(s.proxy ? { proxy: s.proxy } : {}) } : null; };
  async function grantFor(id, tab) { const k = grantKey(String(id || '').slice(0, 64)); const { [k]: g } = await chrome.storage.session.get(k);
    if (!g || g.tab !== tab?.id || !(g.exp > now())) return null; const s = siteOf(tab); return s && s.org === g.site.org && s.site === g.site.site ? g : null; }
  const notGranted = () => refuse('not_confirmed', 'This write was not confirmed: save again.');
  // the code a grant names: its branch (from the page's path and set, never the page's own) and what it writes, pinned by its digest
  async function codeOf(site, { path, set, blocks, looks, revisions, name: named }, kind) { const made = W.madeOf(blocks); const ls = W.looksOf(looks); const revs = W.revisionsOf(revisions);
    const name = kind === 'version' || kind === 'block' ? named : kind === 'page' ? W.pageBranch(path) : W.setBranch(path, set); const branch = W.branchOf(site, name).branch;
    return { branch, name, files: W.codeFiles({ blocks: made, looks: ls, revisions: revs }), sha: await shaOf({ blocks: made, looks: ls, ...(revs.length ? { revisions: revs } : {}) }), made, looks: ls, revisions: revs }; }

  // the code an operation is handed, as the grant's kind names it (writeCode writes it, openPullRequest words its pull request): null when it
  // has no page
  async function codeFor(g, site, { path, set, blocks, looks, revisions }) { const base = g.kind === 'page' || g.kind === 'version' || g.kind === 'block' ? path : baseOf(path); if (base == null && g.kind !== 'version' && g.kind !== 'block') return null;
    const c = await codeOf(site, { path: base, set, name: g.kind === 'block' ? g.code.name : g.version?.name, blocks: g.kind === 'block' ? (blocks || []).filter((b) => b?.direction?.of === g.block || (b?.name === g.block && !b?.direction)).slice(0, 1) : blocks, looks, revisions: g.kind === 'block' ? (revisions || []).map((r) => ({ ...r, block: g.block })) : [] }, g.kind); return { ...c, base }; }
  // the words of a set's or a block's pull request (site-write.mjs pullWords), from the code's pieces and the pages it names
  const pullOf = (site, kind, { path, pages, block }, c) => W.pullWords(kind === 'block' ? { site, path: '', blocks: c.made, looks: c.looks, revisions: c.revisions, block, pages } : { site, path: pages[0] || `${path}/variants`, blocks: c.made, looks: c.looks, pages });

  // ---------- the operations ----------
  // of a set's documents beside their page, the ones a set of the tab's page wrote there, by the server's own record of the page's sets
  // (its variants route, asked with the person's session: a variant of that path, written at that path of the tab's site). The plan says
  // which space of the page the sets are in (space), nothing else; with no answer, none
  const ownOf = async (tab, site, space, paths) => { const r = await ask('variants', { url: String(tab.url).split('#')[0], ...(typeof space === 'string' && /^[a-z0-9_-]{4,40}$/i.test(space) ? { space } : {}) }); const sets = Array.isArray(r?.sets) ? r.sets.filter((x) => x && !x.fromOthers) : [];
    return paths.filter((d) => sets.some((x) => (Array.isArray(x.variants) ? x.variants : []).some((v) => { const at = v?.path === d && typeof v.url === 'string' ? E.edsOf(v.url) : null; return !!at && at.org === site.org && at.site === site.site && at.doc === d; }))); };
  // what the overlay means to write, confirmed by the person in the extension's own card: the kind (drafts: a set's documents; page: a new
  // page, its images and new code; code: a set's code and pull request), the documents' paths, the images' number, the previews, the code
  async function confirmWrites({ plan }, _progress, tab, frameId) {
    const site = siteOf(tab); if (!site) return refuse('no_site', 'This page is not on a site the extension can write to.');
    const p = plan && typeof plan === 'object' ? plan : {}; if (p.site && (p.site.org !== site.org || p.site.site !== site.site)) return refuse('not_this_site', 'Only for the page\'s own site.');
    if (!confirm) return refuse('no_confirm', 'This extension has no confirmation card for writes.');
    const kind = ['drafts', 'page', 'code', 'version', 'block', 'rules', 'design'].includes(p.kind) ? p.kind : null; if (!kind) return refuse('bad_plan', 'Not a write the extension knows.');
    if (kind === 'rules') return confirmRules(site, p, tab, frameId);
    if (kind === 'design') return confirmDesign(site, p, tab, frameId);
    // a version of the page (a changed page): its place is the background's to name, from its name and the page (site-write.mjs versionOf)
    const ver = kind === 'version' ? W.versionOf(site, String(p.name || '').slice(0, 80) || 'a changed page', typeof p.page === 'string' && (p.page === '/' || W.pathOk(p.page.replace(/\/$/, ''))) ? p.page : '/') : null;
    if (ver) ver.name = String(p.name || '').slice(0, 80) || 'a changed page';
    const docs = ver ? [ver.path] : list(p.docs, 6); const preview = ver ? [ver.path] : list(p.preview, 6); const path = baseOf(p.path); if (path == null) return refuse('bad_plan', 'The page needs a path: lowercase words joined by hyphens.');
    // a block's own code (Save code on its board): no document, its branch named for the block (sl-block-<name>)
    const blockName = kind === 'block' ? String(p.block || '') : null; if (kind === 'block' && !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(blockName)) return refuse('bad_plan', 'A block of the site, by its name.');
    const noDocs = kind === 'code' || kind === 'block';
    if (!docs.every(W.pathOk) || !preview.every((x) => docs.includes(x)) || (!noDocs && !docs.length) || (noDocs && docs.length)) return refuse('bad_plan', 'Those are not pages Stardust can write.');
    // (a set's drafts: variants only, among the site's drafts or, from before, beside their page: site-write.mjs draftOf)
    if (kind === 'drafts' && !docs.every((d) => W.draftOf(d)?.kind === 'variant')) return refuse('bad_plan', 'Those are not variants of this page.');
    // (the ones beside their page, outside the site's drafts: the card is told which, and each is written only where no document is; but the
    // ones the server's record of a set of this page names as written there, own, are written again: the card is told those apart)
    const before = kind === 'drafts' ? docs.filter((d) => W.draftOf(d).before) : []; const own = before.length ? await ownOf(tab, site, p.space, before) : []; const beside = before.filter((d) => !own.includes(d));
    if (kind === 'page' && docs.length !== 1) return refuse('bad_plan', 'A new page is one document.');
    // what each document holds, handed over with the plan, and the images it names: a yes is for this content, and each is written once
    // (writeDocument, writeImages). The same in every build
    const html = list(p.html, 6); const held = html.length === docs.length && html.every((x) => typeof x === 'string' && x); const pics = list(p.pictures, 20).map(pictureOf);
    if (!held || Math.min(20, Number(p.images) | 0) > pics.length) return refuse('bad_plan', 'The save did not say what it writes: load the page again, then save.');
    const sums = Object.fromEntries(await Promise.all(docs.map(async (d, i) => [d, await shaOf(html[i])]))); const pictures = await shaOf(pics);
    const wantsCode = kind === 'code' || kind === 'version' || kind === 'block' || (kind === 'page' && (W.madeOf(p.blocks).length > 0));
    // (a direction of the block, FEEDBACK F40: the block's own code rewritten, on a branch named for the block and the direction)
    const dir = kind === 'block' && p.direction?.direction?.of === blockName && typeof p.direction.name === 'string' && p.direction.name.startsWith(`${blockName}-`) ? p.direction : null;
    const spun = kind === 'block' && !dir && p.spun && p.spun.name === blockName && !p.spun.direction ? p.spun : null; // (a new block, saved from its node: its own folder)
    const code = wantsCode ? await codeOf(site, { path: kind === 'page' ? docs[0] : path, set: p.set, name: kind === 'block' ? (dir ? W.directionBranch(site, blockName, String(dir.direction.slug || 'direction')) : `block ${blockName}`) : ver?.name, blocks: kind === 'block' ? (dir ? [dir] : spun ? [spun] : []) : p.blocks, looks: kind === 'code' || kind === 'version' || kind === 'block' ? p.looks : [], revisions: kind === 'block' ? (p.revisions || []).map((r) => ({ ...r, block: blockName })) : [] }, kind) : null;
    if (kind === 'block' && (code.looks.some((l) => l.block !== blockName) || code.made.some((b) => b.name !== blockName || (!b.replaces && !spun)))) return refuse('bad_plan', `Only the ${blockName} block's code.`);
    if ((kind === 'code' || kind === 'block') && !code.files.length) return refuse('bad_plan', 'There is no new code to save.');
    // the code checked before the card shows it (change-checks.mjs, as the server checks a write it makes): what would not run as code, or runs
    // what it should not, is refused here, nothing shown or written
    const bad = code ? C.codeFindings({ blocks: code.made, looks: code.looks, revisions: code.revisions }) : []; if (bad.length) return refuse('bad_code', `This code cannot be saved: ${bad.slice(0, 4).join('; ')}.`);
    const pages = kind === 'code' ? list(p.pages, 6).filter((x) => W.pathOk(x) && W.variantOfPage(x, path || '/')) : kind === 'block' ? list(p.pages, 3).filter((x) => x === '/' || W.pathOk(x)) : [];
    // (checked first, whatever writes it: without the Adobe token here the server's path writes, and would refuse the same)
    const a = await session(); if (!a || !(await adobeToken())) return refuse('no_token', NO_TOKEN);
    const gh = code ? await ghToken() : null;
    // (the pull request's title and text, for the card to show: made from the pieces the grant's digest pins, as openPullRequest makes them)
    const pull = kind === 'code' || kind === 'block' ? pullOf(site, kind, { path, pages, block: blockName }, code) : null;
    const shown = { kind, site: { org: site.org, site: site.site, ref: site.ref }, repo: `${site.org}/${site.site}`, folder: `/${site.org}/${site.site}`, docs, fresh: kind === 'page' || (kind === 'version' && p.again !== true), images: pics.length, sums, pictures, preview, ...(beside.length ? { beside } : {}), ...(own.length ? { own } : {}),
      code: code ? { branch: code.branch, files: code.files, pr: kind === 'code' || kind === 'block', ...(ver ? { always: true } : {}), ...(pull ? { pull } : {}),
        // (what each file gets and which are scripts, for the card to flag and show: made from the very pieces the grant's digest pins)
        parts: W.codeParts({ blocks: code.made, looks: code.looks, revisions: code.revisions }) } : null, ...(ver ? { version: { slug: ver.slug, url: ver.url, page: p.page || '/' } } : {}), ...(blockName ? { block: blockName, pages } : {}), by: a.email || '', github: gh?.login || null, ...(await hasUi() ? W.saysIn(p) : {}) };
    const said = await confirm({ plan: shown, sender: { tab: { id: tab.id }, frameId: frameId || 0 } }).catch(() => null);
    if (!said) return refuse('no_confirm', 'This extension has no confirmation card for writes.'); if (!said.ok) return refuse('not_confirmed', 'Not saved: the save was not confirmed.');
    const id = hex(16); const g = { id, tab: tab.id, site: shown.site, kind, docs, sums, pictures, ...(beside.length ? { beside } : {}), fresh: shown.fresh, images: shown.images, preview, pages,
      code: code ? { branch: code.branch, name: code.name, files: code.files, sha: code.sha } : null, pr: kind === 'code' || kind === 'block', ...(pull ? { pull: await shaOf(pull) } : {}), ...(blockName ? { block: blockName } : {}), ...(ver ? { version: { ...ver, page: p.page || '/' } } : {}), exp: now() + GRANT_MS };
    const old = Object.entries(await chrome.storage.session.get(null)).filter(([k, v]) => k.startsWith(grantKey('')) && !(v?.exp > now())).map(([k]) => k); if (old.length) await chrome.storage.session.remove(old);
    await chrome.storage.session.set({ [grantKey(id)]: g }); return { grant: id, ...(code ? { branch: code.branch } : {}), ...(ver ? { version: { slug: ver.slug, path: ver.path, url: ver.url } } : {}) }; }

  // rules agreed for the site, into its design system (site-write.mjs writeRules): GitHub only, so no Adobe token is needed; the card shows the
  // rules, the file and the branch, and the grant pins the rules by their digest
  async function confirmRules(site, p, tab, frameId) { const rules = W.rulesOf(p.rules); if (!rules.length) return refuse('bad_plan', 'There is no rule to add.');
    const a = await session(); const gh = await ghToken(); const { branch } = W.branchOf(site, W.RULES_NAME);
    const shown = { kind: 'rules', site: { org: site.org, site: site.site, ref: site.ref }, repo: `${site.org}/${site.site}`, folder: `/${site.org}/${site.site}`, docs: [], preview: [], images: 0, fresh: false, rules,
      code: { branch, files: [W.DESIGN_MD], pr: true }, by: a?.email || '', github: gh?.login || null };
    const said = await confirm({ plan: shown, sender: { tab: { id: tab.id }, frameId: frameId || 0 } }).catch(() => null);
    if (!said) return refuse('no_confirm', 'This extension has no confirmation card for writes.'); if (!said.ok) return refuse('not_confirmed', 'Not saved: the rules were not confirmed.');
    const id = hex(16); const g = { id, tab: tab.id, site: shown.site, kind: 'rules', docs: [], sums: {}, pictures: await shaOf([]), preview: [], images: 0, pages: [], rules: await shaOf(rules), code: { branch, files: [W.DESIGN_MD] }, exp: now() + GRANT_MS };
    await chrome.storage.session.set({ [grantKey(id)]: g }); return { grant: id, branch }; }
  // a redesign pushed: the card lists the branch, the files (design/, the stylesheets added to, the examples) and as whom; the grant pins them
  async function confirmDesign(site, p, tab, frameId) { const files = Array.isArray(p.files) ? p.files.map((f) => ({ path: String(f?.path || ''), content: String(f?.content ?? ''), append: f?.append === true })) : [];
    if (!W.designFilesOk(files)) return refuse('bad_plan', 'Those are not files a design system pushes.'); const name = String(p.name || '').slice(0, 80) || 'a redesign'; const b = W.branchOf(site, `design ${name}`); if (!b) return refuse('bad_plan', 'The design branch has no name.');
    const a = await session(); const gh = await ghToken();
    const shown = { kind: 'design', site: { org: site.org, site: site.site, ref: site.ref }, repo: `${site.org}/${site.site}`, folder: `/${site.org}/${site.site}`, docs: [], preview: [], images: 0, fresh: false, name, version: Number(p.version) || null, pull: W.designWords({ name, title: p.title, body: p.body }),
      code: { branch: b.branch, files: files.map((f) => `${f.path}${f.append ? ' (added to)' : ''}`), pr: true }, examples: (Array.isArray(p.examples) ? p.examples : []).slice(0, 24).map((x) => ({ type: String(x?.type || '').slice(0, 60), path: String(x?.path || '').slice(0, 200) })), by: a?.email || '', github: gh?.login || null };
    const said = await confirm({ plan: shown, sender: { tab: { id: tab.id }, frameId: frameId || 0 } }).catch(() => null);
    if (!said) return refuse('no_confirm', 'This extension has no confirmation card for writes.'); if (!said.ok) return refuse('not_confirmed', 'Not pushed: the push was not confirmed.');
    const id = hex(16); await chrome.storage.session.set({ [grantKey(id)]: { id, tab: tab.id, site: shown.site, kind: 'design', docs: [], sums: {}, pictures: await shaOf([]), preview: [], images: 0, pages: [], name, design: await shaOf(files), pull: await shaOf(shown.pull), code: { branch: b.branch, files: shown.code.files }, exp: now() + GRANT_MS } });
    return { grant: id, branch: b.branch }; }
  async function writeDesign({ grant, files, title, body }, _p, tab) { const g = await grantFor(grant, tab); if (!g || g.kind !== 'design') return notGranted(); const fs = Array.isArray(files) ? files.map((f) => ({ path: String(f?.path || ''), content: String(f?.content ?? ''), append: f?.append === true })) : [];
    if ((await shaOf(fs)) !== g.design) return refuse('not_confirmed', 'Not the files that were confirmed.'); const words = W.designWords({ name: g.name, title, body }); if ((await shaOf(words)) !== g.pull) return refuse('not_confirmed', 'Not the pull request that was confirmed.');
    const gh = await ghToken(); if (!gh) return refuse('no_github', 'Pushing a design system needs your GitHub token.');
    try { const r = await W.writeDesign({ site: siteOf(tab), name: g.name, files: fs, title: words.title, body: words.body, gh: github(gh.token) }); return r.error ? refuse('design', r.error) : r; } catch (e) { return refuse('design', String(e?.message || e).slice(0, 300)); } }
  // the rules the card showed, written as the server's deployment would write them; their pull request opened once
  async function writeRules({ grant, rules }, _p, tab) { const g = await grantFor(grant, tab); if (!g || g.kind !== 'rules') return notGranted(); const list = W.rulesOf(rules);
    if ((await shaOf(list)) !== g.rules) return refuse('not_confirmed', 'Not the rules that were confirmed.'); const gh = await ghToken(); if (!gh) return refuse('no_github', 'Adding a rule to the design system needs your GitHub token.');
    try { const r = await W.writeRules({ site: siteOf(tab), rules: list, gh: github(gh.token) }); return r.error ? refuse('rules', r.error) : r; } catch (e) { return refuse('rules', String(e?.message || e).slice(0, 300)); } }
  // the page's attached images ({ n, url, label }), each into the site's DA media folder, named by its content: from the Stardust server or the
  // page's own site only; { placed: { n: its address in DA, or null } }, kept in the grant for writeDocument. The ones the plan named (the
  // digest of their addresses is the grant's), and once
  const pictured = new Set(); // (asked for, while this worker lives: a second call may hold the grant as it was before)
  async function writeImages({ grant, images }, _p, tab) { const g = await grantFor(grant, tab); if (!g) return notGranted(); const ims = list(images, 20);
    if (g.pictures !== await shaOf(ims.map(pictureOf))) return refuse('not_confirmed', 'Not the images that were confirmed: save again.');
    if (g.pictured || pictured.has(g.id)) return refuse('not_confirmed', 'The images were written already: save again to write them once more.'); pictured.add(g.id);
    const api = await apiBase(); const from = new Set([new URL(tab.url).origin, ...(api ? [new URL(api).origin] : [])]);
    const folder = `/${g.site.org}/${g.site.site}`; const placed = {}; const left = [];
    for (const im of ims) { const n = Number(im?.n); if (!Number.isInteger(n) || n < 1) continue; try { const u = new URL(String(im.url || '')); if (u.protocol !== 'https:' && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(u.origin)) throw new Error('not an address'); if (!from.has(u.origin)) throw new Error('not from Stardust or this site');
      const r = await get(u.href, { credentials: 'omit' }); if (!r.ok) throw new Error(`HTTP ${r.status}`); const type = (r.headers.get('content-type') || '').split(';')[0]; if (!W.IMAGE_EXT[type]) throw new Error('not an image');
      const bytes = new Uint8Array(await r.arrayBuffer()); const p = W.mediaPath(folder, await W.sha1(bytes), type); const fd = new FormData(); fd.append('data', new Blob([bytes], { type }));
      const w = await adobe(`${W.DA}/source${p}`, { method: 'PUT', body: fd }); if (!w.ok) throw new Error(`DA answered ${w.status}`); placed[n] = W.mediaUrl(p); }
      catch (e) { if (e.code === 'no_token') { pictured.delete(g.id); return refuse('no_token', e.message); } left.push(`the image ${String(im?.label || n).slice(0, 80)}: ${String(e?.message || e)}`); placed[n] = null; } }
    // (where they are is the grant's to know: a document takes these places, not ones the page names)
    { const k = grantKey(g.id); const { [k]: now1 } = await chrome.storage.session.get(k); if (now1) await chrome.storage.session.set({ [k]: { ...now1, pictured: true, placed: { ...(now1.placed || {}), ...placed } } }); }
    return { placed, left }; }
  // one document, at a path the grant names, with the digest the card was shown, once; its attached images at the places writeImages kept in
  // the grant. A new page's only where no page is; a set's draft beside its page (outside the site's drafts) only where no document is,
  // unless the server's record of the page's sets names it as written there (confirmWrites: then it is not among the grant's beside)
  const writing = new Set(); // (being written, or written, while this worker lives: a second call may hold the grant as it was before)
  async function writeDocument({ grant, path, html }, _p, tab) { const g = await grantFor(grant, tab); if (!g) return notGranted();
    if (!g.docs.includes(path)) return refuse('not_confirmed', `${String(path).slice(0, 200)} was not confirmed.`);
    if (!g.sums || typeof html !== 'string' || g.sums[path] !== await shaOf(html)) return refuse('not_confirmed', 'This is not what was confirmed: save again.');
    const once = `${g.id} ${path}`; if (g.written?.includes(path) || writing.has(once)) return refuse('not_confirmed', 'It was written already: save again to write it once more.');
    const doc = W.placeImages(html, g.placed && typeof g.placed === 'object' ? g.placed : {}); if (!W.docOk(doc)) return refuse('bad_doc', 'That is not a page Stardust made.');
    const where = `${W.DA}/source/${g.site.org}/${g.site.site}${path}.html`;
    let ok = false; writing.add(once);
    try { const beside = !g.fresh && g.beside?.includes(path);
      if (g.fresh || beside) { const there = await adobe(where); if (there.ok) return refuse('taken', beside ? `A page is already at ${path}, outside the site's drafts: a variant is written over only among the site's drafts.` : `A page is already at ${path}: choose another path.`); }
      const fd = new FormData(); fd.append('data', new Blob([doc], { type: 'text/html' })); const r = await adobe(where, { method: 'PUT', body: fd });
      if (r.status === 401) return refuse('no_token', 'Your Adobe sign-in has expired: sign in again, then save.'); if (r.status === 403) return refuse('forbidden', `Your Adobe account cannot edit ${g.site.org}/${g.site.site} in DA.`);
      if (!r.ok) return refuse('da', `DA answered ${r.status} for ${path}.`);
      { const k = grantKey(g.id); const { [k]: now1 } = await chrome.storage.session.get(k); if (now1) await chrome.storage.session.set({ [k]: { ...now1, written: [...(now1.written || []), path] } }); }
      ok = true; return { path, written: true }; }
    catch (e) { return refuse(e.code || 'da', String(e?.message || e)); } finally { if (!ok) writing.delete(once); } }
  // the documents' preview, never published; where each opens (a set's on the page's own address, a new page's on its code's branch)
  async function preview({ grant, paths, branch }, _p, tab) { const g = await grantFor(grant, tab); if (!g) return notGranted(); const ps = list(paths, 6);
    if (!ps.every((x) => g.preview.includes(x))) return refuse('not_confirmed', 'A preview that was not confirmed.'); if (branch != null && branch !== g.code?.branch) return refuse('not_confirmed', 'Not the branch that was confirmed.');
    const site = siteOf(tab); const urls = {}; const unpreviewed = []; const left = [];
    for (const p of ps) { let r; try { r = await adobe(`${W.HLX}${W.previewPath(site, p)}`, { method: 'POST' }); } catch (e) { if (e.code === 'no_token') return refuse('no_token', e.message); r = { ok: false, status: 502 }; }
      if (!r.ok) { unpreviewed.push(p); left.push(W.notPreviewed(site, p, r.status)); } urls[p] = g.version ? (branch ? g.version.url : W.pageUrlOf(site, p, { own: true }).replace(/\/index$/, '/')) : W.pageUrlOf(site, p, { own: g.kind === 'drafts', branch: branch || null }); }
    return { urls, ...(unpreviewed.length ? { unpreviewed } : {}), left }; }
  // the new code on the branch the grant names, as the server writes it (site-write.mjs writeCode); its preview brought by Code Sync. With no
  // GitHub token, nothing is written and the pieces stay in Stardust, drawn live (said in left)
  async function writeCode({ grant, path, set, blocks, looks, revisions }, _p, tab) { const g = await grantFor(grant, tab); if (!g?.code) return notGranted(); const site = siteOf(tab);
    const c = await codeFor(g, site, { path, set, blocks, looks, revisions }); if (!c) return notGranted(); const { base } = c; if (c.branch !== g.code.branch || c.sha !== g.code.sha) return refuse('not_confirmed', 'Not the code that was confirmed.');
    const gh = await ghToken(); const sync = async (b) => !!(await adobe(`${W.HLX}/code/${site.org}/${site.site}/${b}/*`, { method: 'POST' })).ok;
    // (a set's code is named in its commit by its first variant's place, as the server names it)
    const named = g.kind === 'code' ? g.pages[0] || `${base}/variants` : g.kind === 'version' ? g.version.page : base;
    try { const r = await W.writeCode({ site, path: named || '', branchName: c.name, blocks: c.made, looks: c.looks, revisions: c.revisions, ...(g.kind === 'block' ? { block: g.block } : {}), gh: gh ? github(gh.token) : null, sync, set: g.kind === 'code', always: g.kind === 'version' });
      return r.error ? refuse('code', r.error) : { branch: r.branch, files: r.files, left: r.left }; } catch (e) { return refuse(e.code || 'code', String(e?.message || e).slice(0, 300)); } }
  // the branch's pull request, for the site's code owner (the one there is, when written again): its title and its text are made from the
  // pieces it is handed, which must be the ones the card showed (the digest writeCode checks, and the digest of the words themselves)
  async function openPullRequest({ grant, path, set, branch, blocks, looks, revisions }, _p, tab) { const g = await grantFor(grant, tab); if (!g?.code || !g.pr) return notGranted(); if (branch !== g.code.branch) return refuse('not_confirmed', 'Not the branch that was confirmed.');
    const site = siteOf(tab); const c = await codeFor(g, site, { path, set, blocks, looks, revisions }); if (!c || c.branch !== g.code.branch || c.sha !== g.code.sha) return refuse('not_confirmed', 'Not the code that was confirmed.');
    if ((await shaOf(pullOf(site, g.kind, { path: c.base, pages: g.pages, block: g.block }, c))) !== g.pull) return refuse('not_confirmed', 'Not the pull request that was confirmed.');
    const gh = await ghToken(); if (!gh) return refuse('no_github', 'Opening a pull request needs your GitHub token.');
    try { return await W.openPullRequest(g.kind === 'block' ? { site, path: '', branch, blocks: c.made, looks: c.looks, revisions: c.revisions, block: g.block, pages: g.pages, gh: github(gh.token) } : { site, path: g.pages[0] || `${c.base}/variants`, branch, blocks: c.made, looks: c.looks, pages: g.pages, gh: github(gh.token) }); } catch (e) { return refuse('code', String(e?.message || e).slice(0, 300)); } }

  // ---------- what the person wrote to sites, removed (docs/RETENTION.md, "What a person wrote to sites") ----------
  // For a person who deletes everything of theirs and says to remove what they wrote to sites too. Asked by the extension's own options page
  // only (never an operation a page can ask for): the list is the server's (memory/written, read here with the session), narrowed to what the
  // page showed the person (shown); each thing is removed with the person's own tokens and nobody else's, or left with why:
  //   a document   its preview removed, then the document deleted in DA. One that is published is left as it is (Stardust writes and removes
  //                drafts and previews only); so is one whose state the admin service does not tell
  //   a branch     only one the list names, named as Stardust names its own (sl-…), not the repository's own branch, whose last commit
  //                Stardust made: its open pull requests closed, then the branch deleted
  // Nothing is tried twice. → { sites: [{ site, documents: [{ path, removed | left }], branches: [{ branch, removed, pulls | left }] }],
  // removed: { documents, previews, branches, pulls }, left, needs: ['adobe' | 'github'] (a token that is missing: sign in again, or give one) }
  const ask = async (route, body = {}) => { const api = await apiBase(); const a = await session(api); if (!a || !api) return { error: 'Sign in first.' }; // (the session of that server: signin.js)
    try { const r = await get(`${api}/api/${route}`, { method: 'POST', credentials: 'omit', cache: 'no-store', headers: { 'content-type': 'application/json', 'x-sl-session': a.session }, body: JSON.stringify(body) }); return await r.json().catch(() => ({ error: `HTTP ${r.status}` })); }
    catch { return { error: 'Stardust could not be reached.' }; } };
  const OWN_BRANCH = /^sl-[A-Za-z0-9._-]{1,120}$/; const SITE_NAME = /^([a-z0-9-]+)\/([a-z0-9-]+)$/;
  const NO_ADOBE = 'no Adobe sign-in is kept in this browser session: sign in again'; const NO_GITHUB = 'the extension has no GitHub token of yours';
  async function removeDocument(site, d, tally) { const left = (why) => ({ path: d.path, left: why }); const e = E.edsOf(String(d?.url || ''));
    if (!e || e.org !== site.org || e.site !== site.site || !W.pathOk(e.doc)) return left('not a page Stardust writes on this site'); const at = `/${site.org}/${site.site}`;
    // (the entry names its document twice, by its address and by its path: the two must be the same document, or it is left)
    { const p = String(d?.path || ''); if (e.doc !== (p.endsWith('/') ? `${p}index` : p.replace(/\.html$/, ''))) return left('its address and its path in the list are not the same document'); }
    try { const st = await adobe(`${W.HLX}/status${at}/main${e.doc}`); if (st.status === 401) { tally.needs.add('adobe'); return left('your Adobe sign-in has expired: sign in again'); } if (st.status === 403) return left(`your Adobe account cannot see its state on ${site.org}/${site.site}`);
      if (!st.ok) return left(`the admin service did not tell its state (${st.status})`); const j = await st.json().catch(() => null); if (typeof j?.live?.status !== 'number') return left('the admin service did not tell its state'); if (j.live.status === 200) return left('it is published: Stardust removes drafts only');
      if (j.preview?.status === 200) { const un = await adobe(`${W.HLX}/preview${at}/main${e.doc}`, { method: 'DELETE' }); if (!un.ok && un.status !== 404) return left(un.status === 403 ? `your Adobe account cannot remove previews on ${site.org}/${site.site}` : `its preview could not be removed (${un.status})`); tally.removed.previews += 1; }
      const del = await adobe(`${W.DA}/source${at}${e.doc}.html`, { method: 'DELETE' }); if (del.status === 401) { tally.needs.add('adobe'); return left('your Adobe sign-in has expired: sign in again'); }
      if (del.status === 403) return left(`your Adobe account cannot edit ${site.org}/${site.site} in DA`); if (!del.ok && del.status !== 404) return left(`DA answered ${del.status}`); tally.removed.documents += 1; return { path: d.path, removed: true, ...(del.status === 404 ? { gone: true } : {}) }; }
    catch (x) { if (x.code === 'no_token') { tally.needs.add('adobe'); return left(NO_ADOBE); } return left(String(x?.message || x).slice(0, 200)); } }
  async function removeBranch(site, b, gh, tally) { const name = String(b?.branch || ''); const left = (why) => ({ branch: name, left: why }); const repo = `${site.org}/${site.site}`;
    if (!OWN_BRANCH.test(name)) return left('not a branch named as Stardust names its own'); if (!gh) { tally.needs.add('github'); return left(NO_GITHUB); } const g = github(gh.token);
    try { if ((await g('GET', `/repos/${repo}`)).default_branch === name) return left('it is the repository\'s own branch');
      let head; try { head = (await g('GET', `/repos/${repo}/git/ref/heads/${name}`)).object?.sha; } catch (x) { if (x.status === 404) return { branch: name, removed: true, gone: true, pulls: 0 }; throw x; }
      if (!head || !W.MADE_MARK.test((await g('GET', `/repos/${repo}/git/commits/${head}`)).message || '')) return left('its last commit was not made by Stardust');
      let pulls = 0; for (const pr of await g('GET', `/repos/${repo}/pulls?state=open&head=${encodeURIComponent(`${site.org}:${name}`)}`)) { if (pr?.head?.ref !== name || !Number.isInteger(pr.number)) continue; await g('PATCH', `/repos/${repo}/pulls/${pr.number}`, { state: 'closed' }); pulls += 1; }
      await g('DELETE', `/repos/${repo}/git/refs/heads/${name}`); tally.removed.branches += 1; tally.removed.pulls += pulls; return { branch: name, removed: true, pulls }; }
    catch (x) { if (x.status === 401) { tally.needs.add('github'); return left('your GitHub token no longer works'); } return left(x.status === 403 || x.status === 404 ? `your GitHub token cannot change ${repo}` : String(x?.message || x).slice(0, 200)); } }
  async function removeWritten({ shown = null } = {}) { const listed = await ask('memory/written'); if (!Array.isArray(listed?.sites)) return refuse('list', listed?.error || 'Stardust did not say what you wrote to sites.');
    const tally = { removed: { documents: 0, previews: 0, branches: 0, pulls: 0 }, needs: new Set() }; const gh = await ghToken(); const sites = [];
    const want = Array.isArray(shown?.sites) ? new Map(shown.sites.map((x) => [String(x?.site), { docs: new Set((x?.documents || []).map((d) => String(d?.path))), branches: new Set((x?.branches || []).map((b) => String(b?.branch))) }])) : null;
    for (const s of listed.sites.slice(0, 200)) { const m = SITE_NAME.exec(String(s?.site || '')); const w = want ? want.get(String(s?.site)) : null; if (!m || (want && !w)) continue; const site = { org: m[1], site: m[2] }; const res = { site: s.site, documents: [], branches: [] };
      for (const d of (s.documents || []).slice(0, 400)) if (!w || w.docs.has(String(d?.path))) res.documents.push(await removeDocument(site, d, tally));
      for (const b of (s.branches || []).slice(0, 200)) if (!w || w.branches.has(String(b?.branch))) res.branches.push(await removeBranch(site, b, gh, tally));
      sites.push(res); }
    return { sites, removed: tally.removed, left: sites.reduce((n, x) => n + x.documents.filter((d) => d.left).length + x.branches.filter((b) => b.left).length, 0), needs: [...tally.needs] }; }

  // ---------- a read: the page's versions among the site's drafts ----------
  // The versions of the tab's page kept in the site's drafts (/drafts/stardust/<page path>/versions/, site-write.mjs): the documents DA lists
  // there for the person, each with the address it opens at (its own branch sl-<name>). Only that folder of the tab's own site, with the
  // person's Adobe sign-in; nothing is written. Without the sign-in, or with no such folder, the list is empty
  async function listVersions({ url }, _p, tab) { const site = siteOf(tab); if (!site) return { versions: [] }; let page = '/'; try { page = new URL(String(url || tab.url)).pathname; } catch {}
    const folder = W.versionsFolder(page); if (!W.pathOk(folder)) return { versions: [] };
    let r; try { r = await adobe(`${W.DA}/list/${site.org}/${site.site}${folder}`); } catch (e) { return { versions: [], ...(e.code ? { code: e.code } : {}) }; } if (!r.ok) return { versions: [] };
    const items = await r.json().catch(() => []); const out = [];
    for (const it of Array.isArray(items) ? items : []) { const name = String(it?.name || ''); if (it?.ext !== 'html' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || name.length > 60) continue; const at = Number(it.lastModified);
      out.push({ name, path: `${folder}/${name}`, url: `https://sl-${name}--${site.site}--${site.org}.aem.page${folder}/${name}`, ...(at > 0 ? { at: new Date(at).toISOString() } : {}) }); }
    return { versions: out.sort((a, b) => String(b.at || '').localeCompare(String(a.at || ''))).slice(0, 40) }; }

  // what an operation takes from the overlay: its own arguments, checked by the operation itself
  const argsOf = (op) => ({ plan: op.plan, grant: op.grant, path: op.path, html: op.html, placed: op.placed, images: op.images, paths: op.paths, branch: op.branch, set: op.set, blocks: op.blocks, looks: op.looks, revisions: op.revisions, rules: op.rules, files: op.files, title: op.title, body: op.body });
  return { ops: { confirmWrites, writeImages, writeDocument, preview, writeCode, openPullRequest, writeRules, writeDesign, listVersions }, argsOf, adobe, github, adobeToken, ghToken, siteOf, removeWritten };
}

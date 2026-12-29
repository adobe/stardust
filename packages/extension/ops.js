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
// Stardust — the background's named operations (BROWSER.md, "How", 2): the work the browser does itself for the overlay, each for the site of
// the tab that asks and nothing else. What only the extension holds stays here: the usage data keys the person gave it (keys.js: entered in
// the extension's own page, kept in chrome.storage.local, never given out by the server) and its GitHub token. A page whose key is not
// here, but shared on the server for its site, is read by the server instead (the overlay takes the server's path, as without the
// extension). The overlay asks for them through the bridge as it asks for API calls
// ({ op: { name, url, … } }) and gets results only: findings, a site's map, a design system's state.
//   evidence  the site's skills (skills.mjs: audiences, evidence) run in the sandbox (sandbox.js), their Optel reads fetched here
//   friction  the page's Optel read turned into friction findings (friction.mjs), placed on the page's own blocks and named by their words
//   pack      the page's Optel read (optel-pack.mjs: what each view saw and clicked, per device), for Fix the page
//   data      the page's data view (signals.mjs dataView) from that read, for the board's Usage data panel; the server checks and keeps it
//   measure   a probe (measures.mjs) read on the page's bundles since its version went live (or on the pages that use its block): its counts
//   crawl     the site's map (usage.mjs readUsage), its pages read in the tab with the tab's own login
//   design    the site's design/ read from GitHub with the extension's token (design-github.mjs) and sent to the server (design/read)
//   see       a set's drafts drawn, checked and pictured in hidden frames of the page (see.js), the tab left as it is
// and the writes (writes.js: DA documents and images, previews, a branch and its pull request), each confirmed in the extension's own card.
// Both paths run the same code: these are the server's own modules (./shared), as build.mjs copies them.
import * as shared from './shared/shared.mjs';
import { createWrites, WRITE_OPS } from './writes.js'; import { uiFor } from './ui.js';
import { createKeys } from './keys.js';
import { createSee } from './see.js';

const { skills: SK, friction: FR, usage: US, designGithub: DG, optel: O, optelPack: OP, signals: SG, measures: MS, blockEvidence: BE, place: PL } = shared;
const HELD = 'sl-held';
// what an operation answers when the key is not in this browser but the server holds a copy shared for the site: the overlay takes the
// server's path for that read (its EXT_NOOP), as it does without the extension
export const SERVER_READS = 'the server reads';
const DAY = 86400e3;
const pub = (sk) => ({ id: sk.id, label: sk.label, slot: sk.slot, kind: sk.kind, repo: sk.repo, ref: sk.ref });

export function createOps({ apiBase, session, own = async () => false, config, confirm = null, ready = null, askSee = null, canReach = null }) {
  // the server, as the background asks it (the session of that server added here, as for the overlay's calls: signin.js; own(api): whether
  // the person's usage data keys may be used with it); ready(page): what the background settles
  // before a call about a page goes (whether the person can read its site, so the call is in the right reach)
  const post = async (route, body) => { const api = await apiBase(); const a = await session(api); if (ready && body?.url) await Promise.resolve(ready(body.url)).catch(() => {});
    const r = await fetch(`${api}/api/${route}`, { method: 'POST', credentials: 'omit', cache: 'no-store', headers: { 'content-type': 'application/json', ...(a ? { 'x-sl-session': a.session } : {}) }, body: JSON.stringify(body) });
    return r.json().catch(() => ({ error: `HTTP ${r.status}` })); };
  const endpoint = async () => String((await config()).optelEndpoint || O.BUNDLER).replace(/\/$/, '');
  // What the page's real traffic is read with: where its data comes from (the server's word: its profiles, else what this browser keeps for
  // the site and sends, keys.js), the read's settings, and the key, which is this browser's own (chrome.storage.local, by domain). With no
  // key here: server (the server holds a copy shared for the site: it reads) or nokey. Kept a few minutes, until a key or a source changes.
  // A key is read with only where the server names for the person's own server (own: the one the sign-in was for); for another, as with no key
  const keys = createKeys({ storage: chrome.storage, siteKey: shared.edsUrl.siteKey, normalizePath: O.normalizePath });
  const accessFor = new Map(); chrome.storage.onChanged?.addListener((ch, area) => { if (area === 'local' && (ch.optelKeys || ch.optelFrom)) accessFor.clear(); });
  async function access(url) { const k = String(url).split(/[?#]/)[0]; const from = await keys.fromOf(k).catch(() => null); const sig = JSON.stringify(from);
    // (the server's answer is what is kept a few minutes; the key is looked up here each time, so one just given or removed counts at once)
    let had = accessFor.get(k); if (!(had && had.sig === sig && Date.now() - had.at < 5 * 60e3)) { had = { at: Date.now(), sig, r: await post('optel/access', { url, ...(from ? { from } : {}) }) }; if (had.r?.domain) accessFor.set(k, had); }
    const r = had.r; const key = r?.domain && (await own(await apiBase())) ? await keys.keyOf(r.domain) : null;
    return key ? { domain: r.domain, path: r.path, key, locales: !!r.locales, hourly: !!r.hourly, minDays: Number(r.minDays) || 0 }
      : r?.domain && r.shared ? { server: true, domain: r.domain, path: r.path } : { nokey: true, domain: r?.domain || '', path: r?.path || '', error: r?.error && r.error !== 'nokey' ? r.error : '' }; }
  // an operation's answer when it has no key to read with: the server reads (its shared copy), or there is no key at all
  const noKey = (acc) => (acc.server ? { error: SERVER_READS } : { nokey: true, domain: acc.domain, ...(acc.error ? { error: acc.error } : {}) });
  // whether this page can be read, for the overlay to say or ask: a key here, a copy on the server, where the data comes from; never a key
  async function keyState({ url }) { const acc = await access(url); return { domain: acc.domain || '', path: acc.path || '', local: !!acc.key, shared: !!acc.server }; }
  // a bundle file of the page's own domain, fetched with the key added here; only the page's own views go back
  // (here: the page's own views, or those of the pages given, on the same site)
  const bundleFetch = (acc, base, here = OP.pageMatch(acc)) => async (url) => { let u; try { u = new URL(url); } catch { return { status: 400, text: '' }; } const b = new URL(base);
    if (u.origin !== b.origin || !u.pathname.startsWith(`${b.pathname.replace(/\/$/, '')}/bundles/${acc.domain}/`) || u.searchParams.get('domainkey') !== HELD) return { status: 403, text: '' };
    u.searchParams.set('domainkey', acc.key); const r = await fetch(u.href, { credentials: 'omit' }).catch(() => null); if (!r) return { status: 502, text: '' }; if (!r.ok) return { status: r.status, text: '' };
    const j = await r.json().catch(() => null); const keep = (j?.rumBundles || []).filter((x) => here(O.pathOf(x))); return { status: 200, text: JSON.stringify({ rumBundles: keep }) }; };
  const asResponse = (f) => async (u) => { const a = await f(u); return new Response(a.text, { status: a.status, headers: { 'content-type': 'application/json' } }); };

  // ---------- the sandbox: an offscreen document, opened for a job and closed after it; one job at a time ----------
  let waiter = null;
  chrome.runtime.onConnect.addListener((port) => { if (port.name !== 'sl-sandbox') return;
    if (port.sender?.tab || port.sender?.url !== chrome.runtime.getURL('offscreen.html')) { port.disconnect(); return; } const w = waiter; waiter = null; if (w) w(port); else port.disconnect(); });
  const closeDoc = () => chrome.offscreen.closeDocument().catch(() => {});
  async function runNow(job, fetchImpl, progress) {
    await closeDoc(); const got = new Promise((ok) => { waiter = ok; });
    await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['WORKERS'], justification: 'Runs a skill of the site in a Worker, apart from the page.' });
    const port = await Promise.race([got, new Promise((ok) => setTimeout(() => ok(null), 20000))]); if (!port) { waiter = null; await closeDoc(); return { error: 'The skills sandbox did not start.' }; }
    try { return await new Promise((resolve) => { let over = false; const done = (r) => { if (over) return; over = true; clearTimeout(t); resolve(r); };
      const t = setTimeout(() => done({ error: 'The skill took too long (5 minutes).' }), 5 * 60e3);
      port.onMessage.addListener(async (m) => { if (m?.fetch) { const a = await fetchImpl(m.fetch.url).catch(() => ({ status: 502, text: '' })); if (!over) port.postMessage({ fetched: { n: m.fetch.n, ...a } }); }
        else if (m?.progress) progress?.(String(m.progress).slice(0, 200)); else if (m?.done) done(m.done); });
      port.onDisconnect.addListener(() => done({ error: 'The skills sandbox closed.' })); port.postMessage({ job }); }); }
    finally { port.disconnect(); await closeDoc(); } }
  let chain = Promise.resolve();
  const exclusive = (fn) => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };
  const runJob = (job, fetchImpl, progress) => exclusive(() => runNow(job, fetchImpl, progress));
  // looking at a page's drafts in hidden frames (see.js) takes the same one document, so it waits its turn with the skills
  const seeing = createSee({ exclusive, siteKey: shared.edsUrl.siteKey, ask: askSee, can: canReach });
  // one skill on one page: its job, its reads through bundleFetch
  // (its files are fetched here, not in the sandbox, and each is handed over only when its content has the digest the server recorded when the
  // skill was installed: skills.mjs skillSources. A file that is not the one installed stops the run, and says so)
  async function runSkill(sk, acc, progress) { const cfg = await config(); const base = SK.skillBase(sk, cfg.skillsFrom ? `${String(cfg.skillsFrom).replace(/\/$/, '')}/gh/` : undefined); const ep = await endpoint();
    const src = await SK.skillSources(sk, base, (u) => fetch(u, { credentials: 'omit', cache: 'no-store' })); if (src.error) return { error: src.error };
    const job = { skill: { id: sk.id, kind: sk.kind, repo: sk.repo, ref: sk.ref, files: sk.files }, base, sources: src.sources, imports: src.imports, page: { domain: acc.domain, path: acc.path }, ...(ep !== O.BUNDLER ? { endpoint: ep } : {}) };
    return runJob(job, bundleFetch(acc, ep), progress); }

  // ---------- the operations ----------
  // the site's skills on this page: the audiences (a day kept here per page and skill) and each evidence skill's findings
  async function evidence({ url }, progress) {
    const list = (await post('skills', { url }))?.skills || []; const aud = list.find((x) => x.slot === 'audiences' && x.kind === 'optel-cohorts'); const ev = list.filter((x) => x.slot === 'evidence' && x.kind === 'browser-module').slice(0, SK.RUNS.evidence);
    if (!aud && !ev.length) return { none: true };
    const acc = await access(url); if (!acc.key) return noKey(acc);
    const out = { domain: acc.domain, path: acc.path };
    if (aud) { const k = `aud:${acc.domain}${acc.path}:${aud.id}@${aud.ref}`; const { [k]: kept } = await chrome.storage.local.get(k);
      if (kept?.data && Date.now() - kept.at < DAY) out.audiences = { skill: pub(aud), data: kept.data, kept: true };
      else { progress?.({ text: `Reading this page's real traffic with ${aud.label}…` }); const r = await runSkill(aud, acc, (t) => progress?.({ text: `Reading this page's real traffic with ${aud.label}… ${t}` }));
        const data = r?.data ? SK.audiencesOf(r.data) : null; out.audiences = data ? { skill: pub(aud), data } : { skill: pub(aud), error: r?.error || 'the skill sized no audience' };
        if (data) await chrome.storage.local.set({ [k]: { at: Date.now(), data } }); } }
    out.evidence = [];
    for (const sk of ev) { progress?.({ text: `Reading the evidence with ${sk.label}…` }); const r = await runSkill(sk, acc, (t) => progress?.({ text: `${sk.label}: ${t}` }));
      out.evidence.push(r?.result ? { skill: pub(sk), ...SK.evidenceOf(r.result, sk, { at: new Date().toISOString() }) } : { skill: pub(sk), error: r?.error || 'no result' }); }
    return out; }
  // friction on this page: its bundles read here (the last day, a week, a month: until there are enough views), named from the page itself
  // (with the page's own blocks, as the overlay lists them: read from the page's one read of all its visits, placed on those blocks and
  // named by their words; the server does the same on its own read. Without them, an older overlay: the read of its own, as before)
  async function friction({ url, page, force }, progress, tab) {
    const acc = await access(url); if (!acc.key) return { nokey: true, domain: acc.domain }; const index = PL.pageIndexOf(page); if (!index) return frictionRead(acc, progress, tab);
    const r = await packRead(acc, { force }, progress); if (!r.pack) return r; const read = FR.frictionOfPack(r.pack, { page: { domain: acc.domain, path: acc.path }, index });
    return { findings: FR.frictionFindings(read, { at: new Date().toISOString() }), views: read.views, sampled: read.sampled, days: read.days }; }
  async function frictionRead(acc, progress, tab) {
    const k = `fr:${acc.domain}${acc.path}`; const { [k]: kept } = await chrome.storage.local.get(k); if (kept?.findings && Date.now() - kept.at < DAY) return { ...kept, kept: true };
    const ep = await endpoint(); const f = asResponse(bundleFetch(acc, ep)); let views = []; let days = 30;
    for (const [last, n] of [['1d', 1], ['7d', 7], ['30d', 30]]) { const r = await O.loadBundles({ domain: acc.domain, domainKey: HELD, last, granularity: 'hour', fetch: f, endpoint: ep, filter: (b) => OP.pageMatch(acc)(O.pathOf(b)),
      onProgress: (d, t) => progress?.({ text: `Reading how visitors use this page… ${d}/${t} hours` }) }); views = r.bundles; days = n; if (views.length >= 300) break; }
    const read = FR.frictionOf(views, { page: { domain: acc.domain, path: acc.path }, days });
    const names = read.selectors.length && tab ? await namesOn(tab, read.selectors) : {};
    const out = { findings: FR.frictionFindings(read, { names, at: new Date().toISOString() }), views: read.views, sampled: read.sampled, days };
    await chrome.storage.local.set({ [k]: { at: Date.now(), ...out } }); return out; }
  // the words the page shows for each selector (its first match, in the tab's isolated world)
  async function namesOn(tab, selectors) { const [{ result } = {}] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [selectors.slice(0, 20)],
    func: (sels) => Object.fromEntries(sels.map((s) => { let t = ''; try { const el = document.querySelector(s); t = (el?.innerText || el?.getAttribute?.('alt') || el?.getAttribute?.('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 80); } catch {} return [s, t]; }).filter(([, t]) => t)) }).catch(() => []);
    return result || {}; }
  // the page's Optel read, here with the key (the server's read is the fallback without the extension): kept a few hours (a day for a site
  // read hour by hour), at most a few pages' at a time; its progress as the server's read streams it
  const PACKS = 'pk:index'; const packTtl = (p) => (p?.hourly ? 24 : 6) * 3600e3;
  async function packRead(acc, { force } = {}, progress) {
    const k = `pk:${acc.domain}${acc.path}`; const { [k]: kept } = await chrome.storage.local.get(k);
    if (!force && kept?.pack && Date.now() - kept.at < packTtl(kept.pack)) { progress?.({ type: 'cached', at: kept.pack.at }); return { pack: kept.pack }; }
    const ep = await endpoint(); const g = OP.readPack({ domain: acc.domain, path: acc.path, locales: acc.locales, hourly: acc.hourly, minDays: acc.minDays, domainKey: HELD, fetch: asResponse(bundleFetch(acc, ep)), endpoint: ep });
    let r; while (!(r = await g.next()).done) progress?.(r.value);
    if (r.value.error) return { error: r.value.status === 403 ? 'The usage data key no longer works for this site.' : r.value.error };
    const { [PACKS]: index = [] } = await chrome.storage.local.get(PACKS); const keep = [k, ...index.filter((x) => x !== k)]; await chrome.storage.local.remove(keep.slice(4));
    await chrome.storage.local.set({ [k]: { at: Date.now(), pack: r.value.pack }, [PACKS]: keep.slice(0, 4) }); return { pack: r.value.pack }; }
  // Fix the page: the read itself (the overlay places the views on the page)
  async function pack({ url, force }, progress) { const acc = await access(url); if (!acc.key) return noKey(acc); return packRead(acc, { force }, progress); }
  // the board's Usage data panel: the data view, in the order the page has its blocks
  // (page: the page's own blocks, as the overlay lists them: what the visits saw and clicked is placed on them, place.mjs)
  async function data({ url, force, blocks, page }, progress) { const acc = await access(url); if (!acc.key) return noKey(acc);
    const r = await packRead(acc, { force }, progress); if (!r.pack) return r;
    return { data: { ...SG.dataView(r.pack, { blocks, page: PL.pageIndexOf(page) }), source: { domain: acc.domain, path: acc.path } } }; }
  // a probe read here (docs/MEASURES.md): the bundles of where its version is visited, from when it went live (else the last 30 days), or of
  // the pages that use its block (paths, the same site); only its counts go back, the server makes them an outcome (measures/keep)
  async function measure({ url, probe, since, paths }, progress) { const p = MS.probeChecked(probe); if (!p) return { error: 'No such probe.' };
    const acc = await access(url); if (!acc.key) return noKey(acc);
    const ep = await endpoint(); const many = paths.length ? new Set(paths.map((x) => OP.samePath(x))) : null; const here = many ? (x) => many.has(OP.samePath(x)) : OP.pageMatch(acc);
    const start = since ? new Date(since) : new Date(Date.now() - 30 * DAY); const end = new Date(); const days = Math.max(1, Math.round((end - start) / DAY));
    try { const r = await O.loadBundles({ domain: acc.domain, domainKey: HELD, start, end, granularity: days <= 3 ? 'hour' : 'day', checkpoints: ['enter', 'click', 'viewblock'], fetch: asResponse(bundleFetch(acc, ep, here)), endpoint: ep,
      filter: (b) => here(O.pathOf(b)), onProgress: (d, t) => progress?.({ text: `Reading its visits… ${d}/${t}` }) });
    return { count: MS.readProbe(r.bundles, p, { paths: many ? [...many] : null }), days, domain: acc.domain, path: acc.path }; }
    catch (e) { return { error: e?.status === 403 ? 'The usage data key no longer works for this site.' : String(e?.message || e).slice(0, 200) }; } }
  // the site's map, its pages read in the tab (with its login), the record made here as the server makes it
  async function crawl({ url }, progress, tab, frameId) { const origin = new URL(tab.url).origin; let n = 0;
    const get = async (u) => { const x = new URL(u); if (x.origin !== origin) return { ok: false, status: 403, redirected: false, url: u, text: async () => '' };
      const [{ result: r } = {}] = await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [frameId || 0] }, args: [x.href],
        func: async (h) => { try { const q = await fetch(h, { credentials: 'include' }); return { ok: q.ok, status: q.status, redirected: q.redirected, url: q.url, text: q.ok ? (await q.text()).slice(0, 400000) : '' }; } catch { return null; } } }).catch(() => []);
      n += 1; if (n % 8 === 0) progress?.({ text: `Reading the site's pages… ${n}` });
      return r ? { ...r, text: async () => r.text } : { ok: false, status: 502, redirected: false, url: u, text: async () => '' }; };
    const record = await US.readUsage({ origin, path: new URL(url).pathname, fetch: get }); return record.pages ? { record } : { error: 'No page of the site could be read.' }; }
  // the site's design/ from GitHub with the extension's token, sent to the server only when it has not got that tree yet
  // (the token where the writes find it: kept for the browser session, else where the card and options keep it)
  async function design({ url }) { const token = (await chrome.storage.session.get('gh')).gh?.token || (await chrome.storage.local.get('gh')).gh?.token; if (!token) return { state: 'no-token' };
    const where = await post('design/read', { url }); if (where?.error) return { state: 'error', error: where.error };
    try { const src = DG.githubSource({ token, repo: where.repo, ref: where.ref }); const tree = await src.sha(); if (!tree) return { state: 'none' };
      let r = await post('design/read', { url, tree }); if (r?.need) r = await post('design/read', { url, tree, files: Object.fromEntries(await src.files()) });
      return r?.have ? { state: 'read', sha: r.sha } : { state: 'error', error: r?.error || 'not kept' }; } catch (e) { return { state: 'error', error: String(e?.message || e).slice(0, 200), code: e?.code || 'error' }; } }

  const writes = createWrites({ apiBase, session, confirm, hasUi: async () => !!(await config?.())?.ui, pins: async () => uiFor(await config?.(), (await chrome.storage.sync?.get('ui').catch(() => null))?.ui) === 'next' });
  // A block's evidence across the site (block-evidence.mjs): the domain's bundles of the pages that use it (the site's map gives them; their
  // production paths as the page's own is mapped), read here with the key, their views counted per page, the 30 most viewed kept, and the
  // block's friction summed over them. Only the block's pages' views go back into the read; only findings and counts go to the overlay
  // (the site's hourly files newest first, each read as it comes and only the block's pages' views kept, within a time that fits a run:
  // block-evidence.mjs readHours. A production site with heavy traffic writes tens of MB an hour: what was read by then is the evidence,
  // and how much that was goes with it (window). index: the pages' own blocks, as the overlay lists them, for placing what was clicked)
  async function blockEvidence({ url, block, paths, index }, progress) { if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(String(block || ''))) return { error: 'A block, by its name.' };
    const acc = await access(url); if (!acc.key) return { nokey: true, domain: acc.domain }; // (the overlay then has the server read it, when it holds a copy)
    const copyOf = BE.livePaths(new URL(url).pathname, acc.path, paths); if (!copyOf.size) return { error: 'the block is on no page that could be read' };
    const ep = await endpoint(); let w;
    try { w = await BE.readHours({ url: (date) => O.bundleUrl({ domain: acc.domain, domainKey: acc.key, date, granularity: 'hour', endpoint: ep }), wanted: (u) => copyOf.has(BE.pathOfView({ url: u })),
      onProgress: (d, t) => progress?.({ text: `Reading how visitors use the ${block} block… ${d}/${t} hours` }) }); }
    catch (e) { const said = String(e?.message || e).split(acc.key).join('…').slice(0, 200); console.warn(`[stardust] block evidence, ${block}: ${said}`); return { error: said }; }
    const window = BE.windowOf(w); if (['time', 'size', 'key'].includes(w.ended) || w.failed) console.warn(`[stardust] block evidence, ${block} on ${acc.domain}: ${window.says} (${Math.round(w.ms / 1000)} s)`);
    if (w.ended === 'key') return { error: 'The usage data key no longer works for this site.', window };
    return { ...BE.blockRead(w.views, { block, domain: acc.domain, copyOf, days: BE.windowDays(w), at: new Date().toISOString(), indexes: index && typeof index === 'object' ? index : null }), window }; }
  const OPS = { evidence, friction, crawl, design, pack, data, blockEvidence, measure, keyState, see: seeing.see, ...writes.ops };
  // what else an operation takes from the overlay, checked: read again (force), the page's blocks in its order; a probe, since when, which pages
  const argsOf = (op) => ({ force: op.force === true, blocks: (Array.isArray(op.blocks) ? op.blocks : []).filter((b) => typeof b === 'string' && /^[a-z0-9-]{1,60}$/.test(b)).slice(0, 60),
    probe: op.probe && typeof op.probe === 'object' && JSON.stringify(op.probe).length < 4000 ? op.probe : null, since: /^\d{4}-\d\d-\d\d/.test(op.since || '') ? String(op.since).slice(0, 40) : '',
    paths: (Array.isArray(op.paths) ? op.paths : []).filter((x) => typeof x === 'string' && /^\/[^\s?#]{0,300}$/.test(x)).slice(0, 30), ...(typeof op.block === 'string' ? { block: op.block.slice(0, 60) } : {}),
    // (the page's own blocks, for placing what the visits saw and clicked: checked and trimmed where it is used, place.mjs pageIndexOf)
    ...(op.page && typeof op.page === 'object' && JSON.stringify(op.page).length < 400000 ? { page: op.page } : {}),
    // (a block's pages, each with its own blocks: for placing its evidence, the same way)
    ...(op.index && typeof op.index === 'object' && JSON.stringify(op.index).length < 600000 ? { index: op.index } : {}) });

  // an operation asked by a tab's overlay: only for that tab's own site; its progress as events, its answer at the end
  async function handle(port, m, tab) { const { id } = m; const op = m.op || {};
    try { if (!OPS[op.name]) throw new Error('No such operation.'); if (!tab?.url) throw new Error('No tab.');
      let u; try { u = new URL(String(op.url || '')); } catch { throw new Error('Not an address.'); } if (u.origin !== new URL(tab.url).origin) throw new Error('Only for the page\'s own site.');
      const progress = (ev) => port.postMessage({ id, ev: JSON.stringify({ type: 'progress', ...ev }) });
      port.postMessage({ id, done: true, result: await OPS[op.name]({ ...(WRITE_OPS.has(op.name) ? writes.argsOf(op) : op.name === 'see' ? { job: op.job } : argsOf(op)), url: u.href }, progress, tab, port.sender?.frameId || 0) }); }
    catch (e) { port.postMessage({ id, done: true, error: String(e?.message || e) }); } }
  return { handle, ...OPS, runSkill, frictionRead, packRead, access, bundleFetch, HELD, writes, keys, seeing };
}

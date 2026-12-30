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
// The API, independent of the host: the Node server (packages/node) and the Worker (packages/worker) both call a handler made by
// createHandler({ auth, modules }). ctx = { store:{get,put}, assets:{json}, llm: the model client (client.mjs) | null, env, waitUntil }.
//   auth     who is asking (auth.mjs): anonymous by default; a host can plug in its own sign-in
//   modules  optional features outside the core, each { name, features, overlay?: [add-on scripts], route(kit), open(route), reset(ctx, where),
//            promptSetup?: the setup lines of the whole-site prompt (push.mjs designPrompt) } (see README); identify names the add-on scripts of
//            the modules whose features are on, and the overlay loads them
import { pageFor, profilesOf, sharedIdOf } from './registry.mjs';
import { buildComments, audienceLine } from './analyse.mjs';
import { system, userMessage, impactMessage, events, parseParts, matchCandidate, tunersFor, tunerList, TN_CHOICES, suggestFor, quickTuners, quickDefaults } from './llm.mjs';
import { id as mkId, words, closing, pct, suggestions, countWords, sentences, firstSentence, plainLine } from './text.mjs';
import { fixRun, fixList, issuesAsFindings, fixIntent, FIX_SOURCE } from './fix.mjs';
import { table as modelTable, params, modelFor } from './models.mjs';
import { stable, stableSystem } from './cache.mjs';
import { siteOf, hasKey, keyFor, sourceOf, sharedKeyOk, shareKey, unshareKey, read as optelRead } from './optel.mjs';
import { issuesRun } from './issues.mjs';
import { route as whoAnswers, optelAgent, hereOfData } from './agents.mjs';
import { list as boardList, save as boardSave, remove as boardRemove, pack as boardPack, FILE_TEXT, locate as boardLocate, source as boardSource, search as boardSearch, entry as boardEntry, plainThumb } from './board.mjs';
import { edsOf, sitePath, pathKey } from './eds-url.mjs';
import { remember, ledger, siteLedger, siteChangesText } from './memory.mjs';
import { memoryFor, memoryWith, personOf, ownerOf, spaceOwner, spaceHolder } from './memorydb.mjs';
import { guidePack, sitePack, answerFor, nowOf } from './answer.mjs';
import { guideSections } from './guide.mjs';
import { locatePart } from './part.mjs';
import { moveOf, movesIn, moveSays, pageKnown } from './moves.mjs';
import { recordOf, recordWords, briefText, recallText, fold, asRecord } from './records.mjs';
import { traitsOfChange, traitsOfLines, traitsOfCss, signalsOf, tendencies, tasteView, tasteLines, answerOf, keyOk as tasteKeyOk } from './taste.mjs';
import { prefScope } from './prefs.mjs';
import { repoOf, siteKeyOf, githubAccess, accessNow, noAccessText, accessLine, itemOf, ownPrefs, isOwn, promoted, sharedView, siteBrief, ACCESS_RECHECK } from './sitememory.mjs';
import { planOf, sameSkeleton, designBrief, remediesText, whoOf, requestName, titleOf } from './designer.mjs';
import { readInput, decide, WHERE, toolsOf, aboutFrom, aboutText } from './intake.mjs';
import { opportunitiesOf, decideOf, opportunityId, actionsOf, splitOf, runsOf, blockActionsOf, blockRunOf, sourcesOf, siteActionsOf, siteSplitOf, siteRunsOf } from './define.mjs';
import { cutForBrief } from './designer.mjs';
import { findingsOfData, findingsCard, findingOf, checkFindings, intentOf, intentId, checkIntent, withoutIds } from './findings.mjs';
import { SOURCE_ID as FRICTION, frictionFindings, frictionOfPack } from './friction.mjs';
import { partsOf, partOf, pageIndexOf } from './place.mjs';
import { BLOCK_PAGES, livePaths, blockRead, pathOfView, readHours, windowOf, windowDays } from './block-evidence.mjs';
import * as optelClient from './vendor/optel-client.js';
import { replaySnippet } from './site-write.mjs';
import { measuresRoute, measureSet } from './outcomes.mjs';
import { rolesOf, EVIDENCE_SYSTEM, evidenceFindings, evidenceList, sourceOfRef, picksOf, siteEvidenceAsk } from './attachments.mjs';
import { scopeOps } from './scope.mjs';
import { branchOf as siteBranchOf, designNames, versionOf as siteVersionOf, versionOfBefore as siteVersionBefore, variantsFolder, versionPlaceOk, drawnMetaOf } from './site-write.mjs';
import { progressOf } from './progress.mjs';
import { DRAFT_ID, newDraft, draftMeta, changeDraft, restoreDraft, draftCss, draftCounts, draftStore, nameLine, SYSTEM_ASK, SYSTEM_ASK_IN_PLACE, askContent, askAnswerOf } from './draft.mjs';
import { pageTypesOf } from './pagetypes.mjs';
import { coverageOf, cellOf } from './coverage.mjs';
import { designFiles, designBody, designPrompt, exampleFile } from './push.mjs';
import { MIGRATE_SYSTEM, migrateContent, migrationOf, migrationChecks, migrationMeta, PAGE_PATH as MIG_PATH } from './migrate.mjs';
import { parsePack, designOf, textsOf, designFor, designNote, designEvent, sourceFiles, sourceFor, contractText, uploadOf, uploadKey, shapesOf, partRolesOf, roleFindings, blockSystemText, browserKey, keepBrowserRead } from './design.mjs';
import { checkOps, scriptFindings } from './checks.mjs';
// what a client may post as a change (shared: the extension's background runs the same before it sends, docs/CHECKS.md)
import { keepRemoved, dropRemoved, removedOf, removedSaid, removedKey, removedSiteKey } from './removed.mjs';
import { cleanHtml, cleanCss, cleanOps, addonOps, modelOps, markupFinding, docMended, docFinding, docKept, withoutLookClicks, browserChecked, timed, codeFindings } from './change-checks.mjs';
export { cleanHtml, cleanCss, cleanOps };
// The ops a client posts for a change (edit/keep, proposal/tune) are always checked here, whoever the change is for. A request may say the
// extension's background checked it already (req.checked, the x-sl-checked header: today's extension sends it): that is read and skips
// nothing, since a script outside a browser can say the same. The check's time on ctx.checks
function keptOps(ctx, req, raw, held) { return timed(ctx, 'cleanOps', () => cleanOps(raw, held)); }
import { madeBlock, directionArgs, sampleOf, twinOf, apart, BLOCK_NAME } from './block.mjs';
import { readSiteCss, siteFromVars, definedOf, siteTokens, siteCssText, layoutLeftovers } from './site-css.mjs';
import { inventoryOf, inDraft, readSiteSheets, renameOf } from './design-inventory.mjs';
import { foundationOf } from './foundation.mjs';
import { askDraft, fixDraft, withTied, drawnRead, drawnSays, reachSays } from './design-ask.mjs';
import { SAYS, onOf, askedAt, sayOf, reachesOf } from './says.mjs';
import { siteBlockList, madeAsText, consideredOf, pageDocOf, pageLookOf, cleanMarkup, outlineBands, PAGE_PATH, sitePictures } from './newpage.mjs';
import { siteAbout, siteAboutText } from './site-about.mjs';
import { materialOf, withMaterial, checkLinks, rulesOf, notesOf, materialCoverage, coverageAsk, COVERAGE_ASK, placeholdersIn, resultsOf, resultLines, earlierLine } from './newpage-checks.mjs';
import { dataView, dataViewOf } from './signals.mjs';
import { siteUsage, examplesText, usageText, offPattern, declaredLooks, findContent, contentText, usageRecordOf, usageRecordCheck, withPage, mapKey, listKey, keepMap, indexCheck, pagesKnown, findPages } from './usage.mjs';
import { sectionsOf, sectionsText, composeVariant, revertVariant, siteLinks, hrefsOf, LINK_RULE, drawnOf, sectionName } from './variant.mjs';
import { skillOf, skillsKey, audiencesOf, evidenceOf, installSkill, skillDigests, skillBase, instructionsOf } from './skills.mjs';
import { anonymous } from './auth.mjs';
import { requestToken, IMS_CLIENTS } from './auth-ims.mjs';
import { reachOf as reachFor, personalStore, unscoped, spaceFor, spaceOthers, siteKey as reachSiteKey, checkable, contentRead, readKey, reachWords, READ_RECHECK } from './site-access.mjs';
import { namesOnce } from './query.mjs';
import { WORDS_IN } from './acts.mjs';
import { noteLlm } from './trace.mjs';
import { usageFor, usageStore, noteEngineCalls, MAIN_ROUTES, LimitError, b64Bytes, limitsOf, runCostOf, runOver } from './model-usage.mjs';
import { keepFor, storeFor, sweepSoon, markProtected, refusalOf, forgetEverything, everythingOf, forgetQueued, writtenBy, protectionOf, dropSiteContent } from './retention.mjs';
import { attemptsOf, anySecret } from './attempts.mjs';
import { nodeId, lineage, load as elementsLoad, save as elementsSave } from './elements.mjs';
import { goOnWords } from './go-on.mjs';

// open without a user even when the auth asks for one: the list of models (the extension's options) and the auth's own config
const OPEN = new Set(['models', 'auth/config']);
// an image the page shows (img/<hash>.<ext>) is fetched by the page itself, with no session: its name is its content's hash
const IMG = /^img\/([a-f0-9]{16,64})\.(png|jpg|gif|webp|svg)$/; const IMG_TYPES = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
// An SVG picture, kept as a drawing only: what could run or load when it is opened is taken out (scripts, handlers, script and data addresses,
// foreign content, frames, a document type with entities), again until nothing more is found: taking one thing out can leave another that was
// written around it. null when it is no SVG, or when it still changes at the last pass (SVG_PASSES). base64 in, base64 out
// (a handler is looked for from the first white space before it, not from each one: so a long run of white space is read once)
const SVG_PASSES = 4;
export function svgOnly(b64) { let t = ''; try { t = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))); } catch { return null; } if (!/<svg[\s>]/i.test(t.slice(0, 4000)) || t.length > 2_000_000) return null;
  const once = (s) => s.replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?[^>]*>/gi, '').replace(/<!ENTITY[\s\S]*?>/gi, '').replace(/<(script|foreignObject|iframe|embed|object|audio|video)\b[\s\S]*?<\/\1\s*>/gi, '').replace(/<(script|foreignObject|iframe|embed|object|audio|video)\b[^>]*\/?>/gi, '')
    .replace(/(?<!\s)\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/\s(?:xlink:)?href\s*=\s*(["'])\s*(?:javascript|vbscript|data:(?!image\/(?:png|jpeg|gif|webp)))[^"']*\1/gi, '');
  let clean = t, n = 0; for (let next = once(clean); next !== clean; next = once(clean)) { if (++n >= SVG_PASSES) return null; clean = next; }
  const bytes = new TextEncoder().encode(clean); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin); }
// the features a module brings; without one, the overlay is told to hide their tools (identify's `off`)
const OPTIONAL = ['eds', 'figma', 'express'];
// tools not ready yet: off unless the server turns them on (SL_ON=gallery,split). `next` is the interface being built (docs/NEXT.md): where it
// is off, an overlay that started in it starts again in today's
const UNREADY = ['gallery', 'split', 'next'];

const now = () => new Date().toISOString();
const clip = (s, n = 400) => String(s ?? '').slice(0, n);
const ok = (body, status = 200) => ({ status, body });
const err = (message, status = 400) => ({ status, body: { error: message } });

async function pageData(ctx, page) {
  // pages read live by OpTel (generic or registered without a prepared reading): the thread itself is the context
  if (!page.data?.reading) return { reading: { regions: [], audiences: {} }, regions: [], lessons: [], candidates: [], front: null, catalogue: null };
  const [reading, regions, lessons, cands, front, catalogue] = await Promise.all([ctx.assets.json(page.data.reading), ctx.assets.json(page.data.regions), ctx.assets.json(page.data.lessons), page.data.candidates ? ctx.assets.json(page.data.candidates) : null, page.data.front ? ctx.assets.json(page.data.front).catch(() => null) : null, page.data.catalogue ? ctx.assets.json(page.data.catalogue).catch(() => null) : null]);
  return { reading, regions: Array.isArray(regions) ? regions : regions.regions, lessons: lessons.lessons || lessons, candidates: cands?.candidates || [], front, catalogue };
}
const lessonsById = (all, ids) => (ids || []).map((i) => all.find((l) => l.id === i)).filter(Boolean).slice(0, 8);
// the designer's space (see README, "Keeping your overlays") is per request, on ctx: a streamed reply saves under the space it started in,
// whatever requests arrive meanwhile
const sp = (ctx, p) => (ctx.space ? `${p}:${ctx.space}` : p);
// (a variant's page whose id was once shared by its set: what was kept there, until it has its own; registry.mjs sharedIdOf)
const keptOf = async (ctx, what, p) => { const v = await ctx.store.get(`${what}:${sp(ctx, p)}`); const was = v ? null : sharedIdOf(p); return v || (was && structuredClone(await ctx.store.get(`${what}:${sp(ctx, was)}`))) || []; };
// (a message kept earlier may carry a file's or a reference's small picture that is not base64 throughout: threads are read without it, board.mjs)
const plainRefs = (threads) => { if (Array.isArray(threads)) for (const t of threads) for (const e of (Array.isArray(t?.entries) ? t.entries : [])) if (Array.isArray(e?.refs)) e.refs = e.refs.map(plainThumb); return threads; };
const loadThreads = (ctx, p) => keptOf(ctx, 'threads', p).then(plainRefs);
// A document kept earlier, where it is handed out (a thread's new page and its variants, a variant's document, a migrated page, a design
// push's examples): as it is when the reader passes it; else mended, when the reader passes the mended one; else as it is (change-checks.mjs
// docKept). What is kept stays as it was kept: only what goes out is mended
const keptOut = (html) => docKept(html).html;
const threadsOut = (threads) => (threads || []).map((t) => (!t?.entries?.some((e) => e?.newPage?.html || e?.variant?.html) ? t : { ...t, entries: t.entries.map((e) => (e?.newPage?.html ? { ...e, newPage: { ...e.newPage, html: keptOut(e.newPage.html) } } : e?.variant?.html ? { ...e, variant: { ...e.variant, html: keptOut(e.variant.html) } } : e)) }));
const loadViews = (ctx, p) => keptOf(ctx, 'views', p);
const saveThreads = (ctx, p, t) => ctx.store.put(`threads:${sp(ctx, p)}`, t);
const saveViews = (ctx, p, v) => ctx.store.put(`views:${sp(ctx, p)}`, v);
// the page's memory across comments (memory.mjs): the records of the person signed in (memorydb.mjs), else of this browser's space
const loadDecisions = (ctx, p) => memoryFor(ctx).decisions(p);
// the other pages of the site, for a thread on this one: their records, threads and views, read now (so a change's status is current); the
// pages are the person's, from any browser they worked in: each page's threads and versions are read from the space they were made in
async function siteMemory(ctx, page, url, block) { const site = siteOf(url, ctx.profiles); if (!site) return ''; const mem = memoryFor(ctx);
  const others = (await mem.sitePages(site)).filter((p) => p.pid !== page.id).slice(-8); const decided = new Map();
  const pages = await Promise.all(others.map(async (p) => { const at = { ...ctx, space: p.space ?? ctx.space }; if (!decided.has(p.pid)) decided.set(p.pid, mem.decisions(p.pid));
    const [threads, views, decisions] = await Promise.all([loadThreads(at, p.pid), loadViews(at, p.pid), decided.get(p.pid)]); return { name: p.name, threads, views, decisions }; }));
  return siteLedger({ pages, block, site }); }
// Records for every action (records.mjs): written by the server from what the action did (a status is a fact), kept with the person's
// memory (memorydb.mjs saveRecord); a failure to keep one never stops the action. The page joins the site's pages the memory has seen.
const pathOf = (url) => { try { return new URL(url).pathname; } catch { return ''; } };
// A record written while the person has GitHub access to the site is the site's too (sitememory.mjs: everyone working on it reads what it
// saved, ruled out, decided, measured)
async function keepRecord(ctx, page, url, rec) { const mem = memoryFor(ctx); const site = siteOf(url, ctx.profiles);
  const r = recordOf({ ...rec, by: mem.owner, scope: { site: site || undefined, page: page.id, path: pathOf(url), ...(rec.scope || {}) } }); if (r.error) return null;
  try { await mem.saveRecord(page.id, r); if (site) await mem.notePage(site, { pid: page.id, url: clip(url, 400), name: clip(page.name, 120) });
    const key = ctx.siteKey ? ctx.siteKey(siteKeyOf(url, ctx.profiles)) : siteKeyOf(url, ctx.profiles); if (key && sharedView(r) && (await accessOf(ctx, url)).has) await mem.shareRecord(key, r); return r; } catch (e) { console.error('[records]', e?.message || e); return null; } }
// this person's records on the page's site (every action, the comments too), newest first
async function siteRecords(ctx, page, url) { const mem = memoryFor(ctx); const site = siteOf(url, ctx.profiles); const pages = site ? (await mem.sitePages(site).catch(() => [])).map((p) => p.pid) : [];
  return mem.records({ site, pages: [...new Set([...pages, page.id])] }).catch((e) => { console.error('[records]', e?.message || e); return []; }); }
// What this person did on the site and has not saved yet, and what they saved lately (site/progress; the rules: progress.mjs). It keeps
// nothing. Their pages are the memory's (the last 40 they worked on, never another person's), each read in the space it was made in; without
// a memory database only the open page is known, and the answer says so (partial). A read that fails is an error, never a shorter list.
async function siteProgress(ctx, page, url) { const mem = memoryFor(ctx); const site = siteOf(url, ctx.profiles); const full = !!(ctx.db && site); const e = edsOf(url); const nameOf = (u, n) => ({ path: pathOf(u) || '/', name: clip(n, 120) || pathOf(u) || '/' });
  const list = [{ pid: page.id, url, name: page.name, space: ctx.space || '' }, ...(full ? (await mem.sitePages(site)).filter((p) => p.pid !== page.id).slice(-39) : [])]; // (they come oldest first: the last 39)
  const spaces = [...new Set(list.map((p) => p.space ?? ctx.space ?? ''))]; const by = clip(ctx.user?.name || ctx.user?.email || 'someone', 80); const mine = (x) => !x || x === by;
  const [pages, items, records, systems] = await Promise.all([
    Promise.all(list.map(async (p) => { const at = { ...ctx, space: p.space ?? ctx.space }; const [threads, views, sets] = await Promise.all([loadThreads(at, p.pid), loadViews(at, p.pid), ctx.store.get(varKey(at, p.pid))]); return { page: { id: p.pid, ...nameOf(p.url, p.name) }, threads, views, sets: sets || [] }; })),
    Promise.all(spaces.map((space) => siteChanges({ ...ctx, space }, url))).then((l) => l.flat().filter((c) => full || c.page === page.id)),
    mem.records({ site, pages: list.map((p) => p.pid) }).then((l) => (full ? l : l.filter((r) => r.scope?.page === page.id))),
    // (a design system's drafts are the site's, for everyone on it: the ones this person changed last are their work in progress)
    full && e ? (async () => { const drafts = draftStore(ctx); const k = ctx.siteKey(`${e.org}/${e.site}`); return Promise.all((await drafts.list(k)).map(async (d) => { const [pushes, rows] = await Promise.all([drafts.pushes(k, d.id), drafts.pageRows(k, d.id)]); return { id: d.id, name: d.name, version: d.version, at: d.at, mine: mine(d.by), pushes: pushes.map((x) => ({ ...x, mine: mine(x.by) })), pages: rows.filter((m) => mine(m.by)) }; })); })() : []]);
  return { ...progressOf({ pages, items, records, systems }), ...(full ? {} : { partial: 'no memory' }) }; }
// ---------- the site's memory (sitememory.mjs) ----------
// Whether this person may change the site's memory now: GitHub's answer for the site's repository, as this server last asked it (with the
// token the extension sent on memory/site/access), within its time. { has, repo, why, at }
// (says, fix: what was checked, in words, and what helps: another token, a token; sitememory.mjs accessLine)
const accessSaid = (a) => ({ ...a, ...accessLine(a) });
async function accessOf(ctx, url) { const repo = repoOf(url); if (!repo) return accessSaid({ has: false, repo: null, why: 'no-repo' });
  const v = await memoryFor(ctx).access(repo).catch(() => null); return accessSaid({ ...accessNow(v), repo, at: v?.at || null }); }
// a request's reach as the overlay is told it (never the person's own id)
const reachSaid = (r, asked = null) => ({ shared: !!r.shared, why: r.why, repo: r.repo || null, at: r.at || null, says: reachWords(r, asked) });
// what a person without GitHub access is told when they try to install or remove a skill
const skillsNoAccess = (a) => (!a.repo ? 'Skills plug into an Edge Delivery site.' : noAccessText(a, 'Installing or removing a skill'));
// a person's read of a site ended (the content store said yes before and says no now): what is kept of the site's content in their browsers'
// spaces goes at once when the site is behind a login (retention.mjs); their memory of the site stays theirs
async function accessLost(ctx, url) { const p = await protectionOf(ctx, url); if (!p?.protected) return { keys: 0 }; return dropSiteContent(ctx, { url, person: personOf(ctx.user) }); }
// what is agreed for the site (its items) and what others with access did there (their records, as the site's), for everyone on the site
async function siteMemoryOf(ctx, url, { others = true } = {}) { const key = ctx.siteKey ? ctx.siteKey(siteKeyOf(url, ctx.profiles)) : siteKeyOf(url, ctx.profiles); if (!key) return { key: null, items: [], records: [] }; const mem = memoryFor(ctx);
  const [items, recs] = await Promise.all([mem.siteItems(key).catch(() => []), mem.sharedRecords(key, { others }).catch(() => [])]);
  return { key, items: await mergedRules(ctx, url, items), records: recs.map((r) => { const v = sharedView(r); return v && { ...v, by: r.by }; }).filter(Boolean) }; }
// a rule waiting in its pull request that the site's DESIGN.md has already, as Stardust reads it (its pull request merged): merged, said once
// (the design system says it; the brief leaves it out, the view says it is in DESIGN.md)
async function mergedRules(ctx, url, items) { if (!items.some((i) => i.status === 'proposed')) return items;
  const ds = await designOf(ctx, sourceFor(ctx, url, ctx.ghToken)).catch(() => null); const text = Object.values(ds?.pack?.design?.sections || {}).join('\n').toLowerCase().replace(/\s+/g, ' '); if (!text) return items;
  return items.map((i) => (i.status === 'proposed' && text.includes(String(i.says).toLowerCase().replace(/\s+/g, ' ')) ? { ...i, merged: true } : i)); }
// ---------- taste (taste.mjs): this person's, on every site ----------
// their signals and decisions, and the questions they answered (a decision keyed q:<question>)
async function tasteOf(ctx) { const mem = memoryFor(ctx); const [signals, decisions] = await Promise.all([mem.tasteSignals().catch(() => []), mem.tasteDecisions().catch(() => [])]);
  return { signals, decisions, answered: new Set(decisions.filter((d) => String(d.key).startsWith('q:')).map((d) => d.key.slice(2))) }; }
// a page worked only by hand is one of the site's pages too (a request notes its page when its record is written)
async function noteHand(ctx, page, url) { const site = siteOf(url, ctx.profiles); if (site) await memoryFor(ctx).notePage(site, { pid: page.id, url: clip(url, 400), name: clip(page.name, 120) }).catch((e) => console.error('[memory]', e?.message || e)); }
// signals of one action kept (those of its source replaced first); a failure never stops the action
async function keepSignals(ctx, prefix, list) { try { await memoryFor(ctx).replaceSignals(prefix, list); } catch (e) { console.error('[taste]', e?.message || e); } }
// the looks a variant uses (their class in its document), from its set's looks, and their traits
async function variantLooks(ctx, pid, set, slug) { const t = (await loadThreads(ctx, pid)).find((x) => x.id === set.threadId); const e = t && [...t.entries].reverse().find((x) => x.variant?.slug === slug);
  const html = String(e?.variant?.html || ''); return { variant: e?.variant || null, looks: (set.made?.looks || []).filter((l) => l.class && html.includes(l.class)) }; }
// a run's record: the facts (what was made), their words from a small model call after the run (records.mjs recordWords), the creator's
// preferences and what they ruled out only from their own words (asked)
async function keepRun(ctx, page, url, { action, asked, changes, ...rest }) { if (!changes.length) return null;
  const w = await recordWords(ctx, { action, asked, changes }); const words = w.changes;
  // (a change named by the request, a changed page's draft, keeps that name: the words call writes its why, never another name for it)
  return keepRecord(ctx, page, url, { ...rest, action, step: 'run', changes: changes.map(({ named, ...c }, i) => ({ ...c, status: 'made', what: named ? c.what : words[i]?.what || c.what, why: words[i]?.why || c.why })), ruledOut: w.ruledOut, prefs: w.prefs, open: w.open, words: w.words }); }
// a change's new status (saved, discarded, taken back, shown again), recorded once: a change already at that status is not recorded again;
// its words are the ones it was made with. again: a save of what was saved before is recorded too, since what is in it may be newer
async function keepStatus(ctx, page, url, { changes, again = false, ...rest }) { if (!changes.length) return null; const now = new Map(fold(await siteRecords(ctx, page, url)).filter((c) => c.on).map((c) => [c.on, c]));
  const list = changes.filter((c) => again || !c.on || now.get(c.on)?.status !== c.status).map((c) => { const was = c.on && now.get(c.on); return { ...c, what: c.what || was?.what, kind: c.kind || was?.kind, block: c.block || was?.block }; }).filter((c) => c.what);
  return list.length ? keepRecord(ctx, page, url, { ...rest, changes: list }) : null; }
// a save's own time, from a caller that says how long ago (ms) it read the code it sent: a change made since is not in it. Never later than now
const readAt = (ago) => (typeof ago === 'number' && Number.isFinite(ago) ? { at: new Date(Date.now() - Math.max(0, Math.min(864e5, ago))).toISOString(), again: true } : null);
// the facts of what a run made: its variants (whole pages), its looks (a block's new look), its blocks
// a version's place as a client tells it after writing it (the extension's background, or this server's pages/write): its sl-* branch, its DA
// path among the page's versions (or, written by an extension from before, under its own folder /<slug>/), and its address on that branch
// (site-write.mjs versionOf)
const versionOfBody = (x) => { if (!x || typeof x !== 'object') return null; const slug = String(x.slug || ''), branch = String(x.branch || ''), path = String(x.path || ''), url = String(x.url || '');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || branch !== `sl-${slug}` && branch !== '' || !versionPlaceOk({ slug, path }) || !/^https:\/\/[a-z0-9-]+--[a-z0-9-]+--[a-z0-9-]+\.aem\.page\//.test(url)) return null;
  return { slug, branch: branch || null, path: clip(path, 300), url: clip(url, 400) }; };
// What a client says was written to a site is kept only when the server itself knows it to be the place: the request's own site (the same
// organisation and site, on any of its branches or hosts), and the document the set, the thread or the version itself names. What a script
// of the page says is never taken for where something was written: "Delete everything of yours" later removes what is recorded here
// (retention.mjs writtenBy), with the person's own access.
export const docPathOf = (p) => { const s = String(p || ''); return s.endsWith('/') ? `${s}index` : s.replace(/\.html$/, ''); };
export const writtenAt = (url, href, doc) => { const a = edsOf(String(url || '')); const b = /^https:\/\//.test(String(href || '')) ? edsOf(String(href)) : null; return !!a && !!b && a.org === b.org && a.site === b.site && b.doc === docPathOf(doc); };
// a branch named as Stardust names its own; a pull request of the request's own site's repository
const OWN_BRANCH = /^sl-[A-Za-z0-9._-]{1,77}$/;
const ownPull = (url, pr) => { const e = edsOf(String(url || '')); return !!e && typeof pr === 'string' && new RegExp(`^https://github\\.com/${e.org}/${e.site}/pull/\\d+$`).test(pr); };
// a version's place as the server derives it, from the version's name and the request's page (site-write.mjs versionOf, which names it for
// whoever writes it): what the body says must be that place, on the request's own site
const versionAt = (url, body, v) => { const here = edsOf(String(url || '')); const said = versionOfBody(body); if (!here || !said) return null; let page = '/'; try { page = new URL(url).pathname.replace(/\.html$/, '') || '/'; } catch {}
  const name = String(body.name || v?.title || v?.slug || ''); const is = (want) => want.slug === said.slug && want.path === said.path && (!said.branch || said.branch === want.branch);
  // (the name cut as the extension cuts it, or as a server's own write does; the place among the page's versions, or where an extension
  // from before these still writes it: /<slug>/<the page's path>)
  return [name, name.trim()].some((n) => [siteVersionOf, siteVersionBefore].some((of) => is(of(here, clip(n, 80) || 'a changed page', page)))) && writtenAt(url, said.url, said.path) ? said : null; };
// a look's or a block's plan on a block's board, as D4's plan says a change: its kind, and the findings it cites (only the run's own; none
// with findings given: a design choice)
const blockPlan = (args, doc) => { const kind = ['design', 'behaviour', 'block', 'direction'].includes(args.kind) ? args.kind : null; const have = new Set(doc?.findings || []);
  const cites = String(args.cites || '').split(/[,\s]+/).filter((x) => have.has(x)).slice(0, 8); return { ...(kind ? { kind } : {}), ...(have.size ? (cites.length ? { cites } : { choice: true }) : {}) }; };
// a block's evidence read here (the fallback: no extension, or no key there, and this server holds the site's key): the same read as the
// extension's (block-evidence.mjs: the site's hourly files newest first, each read as it comes, within a time that fits a run; blockRead on
// what was read), the copy's pages mapped as its page is (dataSource). indexes: the pages' own blocks, as the overlay lists them, for placing.
// → the read with its window ({ hours, of, ended, says }), or { nokey }, or { error } (said, kept and logged by the route: never silent)
async function blockServerRead(ctx, url, block, where, given = null, indexes = null) { const src = await sourceOf(ctx, url, given); if (!src) return { error: 'this page has no address to read usage data for' };
  const key = await keyFor(ctx, url, src); if (!key) return { nokey: true, domain: src.domain };
  const copyOf = livePaths(new URL(url).pathname, src.path, where); if (!copyOf.size) return { error: 'the block is on no page that could be read' };
  const w = await readHours({ url: (date) => optelClient.bundleUrl({ domain: src.domain, domainKey: key, date, granularity: 'hour' }), wanted: (u) => copyOf.has(pathOfView({ url: u })), ...(ctx.clock ? { clock: ctx.clock, now: ctx.clock() } : {}), ...(Number(ctx.env?.SL_BLOCK_READ_MS) > 0 ? { budgetMs: Number(ctx.env.SL_BLOCK_READ_MS) } : {}), ...(Number(ctx.env?.SL_BLOCK_READ_MB) > 0 ? { maxBytes: Number(ctx.env.SL_BLOCK_READ_MB) * 1e6 } : {}) });
  const window = windowOf(w); if (w.ended === 'key') return { error: window.says, window };
  return { ...blockRead(w.views, { block, domain: src.domain, copyOf, days: windowDays(w), at: new Date().toISOString(), indexes }), window }; }
async function keepBlockEvidence(ctx, mem, site, at, block, r) { const list = [...(r.findings || []), ...(r.nearby || [])].map(findingOf).filter((f) => !f.error);
  await mem.saveFindings(at.pid, { site, replace: ['optel'], kinds: ['friction'], sourceIds: [FRICTION], list }); await ctx.store.put(at.pages, { pages: r.pages || [], views: r.views || {}, at: new Date().toISOString(), by: 'server', ...(r.window ? { window: r.window } : {}) }); }
// what a read that kept nothing says, kept beside what was read before (if anything) so the run and whoever asks can say why: never silent
const BLOCK_TRIED = 300;
async function keepBlockTried(ctx, at, block, says, by) { const kept = await ctx.store.get(at.pages).catch(() => null); console.error(`[block evidence] ${block}: ${says}`);
  await ctx.store.put(at.pages, { ...(kept && typeof kept === 'object' ? kept : {}), tried: { at: new Date().toISOString(), by, says: clip(says, BLOCK_TRIED) } }).catch(() => {}); }
// how a block's evidence was read, in a sentence: what the last read covered, else why nothing was read
const blockReadNote = (kept) => (kept?.at ? (kept.window?.says || '') : kept?.tried?.says || '');
// (what is kept for a whole site: its findings and intents, under a name of their own beside its pages')
const siteAt = (url, profiles) => { const e = edsOf(url || ''); const site = e ? `${e.org}/${e.site}` : siteOf(url, profiles); return site ? { site, pid: `site:${site}` } : null; };
const blockAt = (site, block) => ({ pid: `block:${site}:${block}`, pages: `blockpages:${site}:${block}` });
// the outputs a page's run makes (DESIGNER.md, Outputs): variants of the page, or a changed page
const OUTPUTS = ['variants', 'changed-page'];
// (what a draft is called in a record: its name, the request's words for a changed page, its plan's for a variant; a draft made before it
// had one, its page's title. For a group only when the draft is: the request's to say, designer.mjs whoOf)
const variantChange = (v) => ({ on: `variant:${v.path}`, what: `${v.name || v.title || v.slug}${v.audience ? `, for ${v.audience}` : ''}`, why: v.intent || '', kind: 'page' });
const lookChange = (l) => ({ on: `look:${l.block}:${l.class}`, what: l.note ? `the ${l.class} look of ${l.block}: ${l.note}` : `the ${l.class} look of ${l.block}`, kind: l.js ? 'behaviour' : 'design', block: l.block });
const blockChange = (b) => ({ on: `block:${b.name}`, what: `the new block ${b.name}${b.title ? ` ("${b.title}")` : ''}${b.note ? `: ${b.note}` : ''}`, kind: 'block', block: b.name });
// a thread's looks and blocks made on a block's board, by their node: what the board shows and discards
// a revision of a block of the site (a change at every block of the name, neither a look nor a new block): its CSS a design change, its
// behaviour a behaviour change; one per block, the latest (on: block:<name>, as its save is recorded, block/written)
const runRevisions = (entries) => { const m = new Map(); for (const e of entries || []) { const pr = e.proposal; if (!pr || pr.replacedBy || pr.block || pr.reach?.look || pr.reach?.level !== 'block' || !pr.reach.block) continue;
  const b = pr.reach.block; m.set(b, { on: `block:${b}`, what: `the ${b} block, revised${pr.note ? `: ${clip(pr.note, 200)}` : ''}`, kind: (pr.ops || []).some((o) => o.op === 'script') ? 'behaviour' : 'design', block: b, proposal: pr.id }); } return [...m.values()]; };
// Looks made on a block's board and chosen for the variants of a page ("Make page variants with these"): named by their nodes, look:<block>:<class>.
// The run has copies of them in its own thread, as if it had made them (so its variants can use them, and their code is drawn, checked and
// saved with them): what the run changes of one is the copy, and the board's stays as it was. null: one of them is not here any more
function looksGiven(threads, nodes) { const out = [];
  for (const id of [...new Set((Array.isArray(nodes) ? nodes : []).filter((x) => typeof x === 'string'))].slice(0, 6)) { const m = /^look:([a-z][a-z0-9-]{0,59}):([a-z0-9][a-z0-9-]{0,60})$/.exec(id); const e = m && liveLook(threads, m[1], m[2]).at(-1); if (!e) return null;
    const { callId, base, replaces, ...pr } = e.proposal; const note = pr.reach.look.note || pr.note || '';
    out.push({ id: mkId('e'), author: 'stardust', text: clip(e.text || note, 400), at: now(), given: true, node: e.node || id, from: e.from ?? null, proposal: { ...JSON.parse(JSON.stringify(pr)), id: mkId('p'), shown: true } }); }
  return out; }
const givenText = (list) => (list.length ? `The creator made ${list.length === 1 ? 'this look' : 'these looks'} on the board of the block, saw ${list.length === 1 ? 'it' : 'them'} there and chose ${list.length === 1 ? 'it' : 'them'} for these variants, one in each, in this order:\n${list.map((e, i) => { const { block, look } = e.proposal.reach; return `${i + 1}. the look "${look.class}" of the ${block} block: ${clip(look.note || e.proposal.note, 400)}\nIts CSS:\n${clip(e.proposal.ops.filter((o) => o.op === 'style').map((o) => o.css).join('\n'), 3000)}`; }).join('\n')}\nThey are ready, as if you had made them in this run: put each on that block's section by its class ("look"), and do not make, rename or change it. What the variants differ in is that look: keep the page's other sections as they are, in their order, and change one only where the look needs it. Make no other look and no new block.\n\n` : '');
const canvasMade = (entries) => [...runLooks(entries).map(lookChange), ...runBlocks(entries).map(blockChange), ...runRevisions(entries)];

// The memory brief (records.mjs briefText): one for every action, built here from this person's records on the site, filtered by the
// action's scope and reach (scope: { reach, blocks, newPage, path }); since: only what changed after it (a run's review). Empty when nothing is
// remembered; a failure to read it never stops the action.
async function memoryBrief(ctx, page, url, scope = {}, { since = null, comments = true } = {}) {
  try { const mem = memoryFor(ctx); const reach = scope.reach || 'page'; const blocks = (scope.blocks || []).filter((b) => /^[a-z0-9-]{1,60}$/.test(b || ''));
    const records = await siteRecords(ctx, page, url);
    let led = ''; if (comments && reach === 'page' && !scope.newPage && !since) { const [threads, views, decisions] = await Promise.all([loadThreads(ctx, page.id), loadViews(ctx, page.id), mem.decisions(page.id)]);
      led = ledger({ threads: threads.filter((t) => !t.variants && !t.newPage), decisions, views, current: null, blocks: Array.isArray(scope.blocks) ? scope.blocks : null }); }
    const nameOf = (c) => (typeof c.block === 'string' ? c.block : c.block?.name); const all = since ? [] : await siteChanges(ctx, url);
    const site = siteChangesText(reach === 'block' ? all.filter((c) => blocks.includes(nameOf(c))) : all, scope.newPage ? null : page.id);
    const outcomes = (await mem.findings(page.id).catch(() => [])).filter((f) => (f.source?.kind === 'outcome' || f.kind === 'outcome') && (reach !== 'block' || blocks.includes(f.where?.block)));
    const sm = await siteMemoryOf(ctx, url); const sb = siteBrief({ items: sm.items.filter((i) => !i.merged), records: sm.records, scope: { reach, page: page.id, blocks } });
    const tt = await tasteOf(ctx); const taste = tasteLines(tt.signals, tt.decisions, tt.answered, { blocks });
    return briefText({ scope: { reach, page: page.id, path: scope.path || pathOf(url), blocks, newPage: !!scope.newPage }, records, since, ledger: led, siteChanges: site, outcomes, siteRules: sb.rules, siteFacts: sb.facts, taste });
  } catch (e) { console.error('[brief]', e?.message || e); return ''; } }
// A comment's part of the brief (its own ledger, the site's pages and changes are the comment memory's, above): the other actions' work on this
// page and on the element's block (variants, new pages, the board), where each stands now, and what they ruled out or preferred there
async function actionsBrief(ctx, page, url, block) { try { const records = (await siteRecords(ctx, page, url)).filter((r) => r.action !== 'comment');
  const sm = await siteMemoryOf(ctx, url); const sb = siteBrief({ items: sm.items.filter((i) => !i.merged), records: sm.records, scope: { reach: 'element', page: page.id, blocks: block ? [block] : [] } });
  const tt = await tasteOf(ctx); const taste = tasteLines(tt.signals, tt.decisions, tt.answered, { blocks: block ? [block] : [] });
  return records.length || sb.rules.length || sb.facts.length || taste.length ? briefText({ scope: { reach: 'element', page: page.id, blocks: block ? [block] : [] }, records, rules: false, siteRules: sb.rules, siteFacts: sb.facts, taste }) : ''; } catch (e) { console.error('[brief]', e?.message || e); return ''; } }
// the paths a request names that the site does not have (act or ask: something it cannot read), with the site's closest pages; a path
// whose page cannot be fetched for another reason (a login, a timeout) is not called unread
async function unreadPaths(ctx, url, paths = []) { if (!paths.length) return { unread: [], near: [] }; let origin; try { origin = new URL(url).origin; } catch { return { unread: [], near: [] }; }
  const known = ((await siteRecord(ctx.store, url).catch(() => null))?.content || []).map((c) => String(c?.path || '').replace(/\/+$/, '') || '/');
  const unread = []; for (const p of paths.slice(0, 3)) { if (known.includes(p)) continue; let r = null; try { r = await globalThis.fetch(`${origin}${p === '/' ? '/index' : p}.plain.html`, { method: 'HEAD', signal: AbortSignal.timeout(4000) }); } catch {} if (r?.status === 404) unread.push(p); }
  const words = (p) => new Set(p.split(/[^a-z0-9]+/).filter(Boolean)); const near = unread.length ? known.map((k) => ({ k, n: [...words(unread[0])].filter((w) => words(k).has(w) || [...words(k)].some((x) => x.startsWith(w.slice(0, 4)))).length })).filter((x) => x.n).sort((a, b) => b.n - a.n).map((x) => x.k).slice(0, 2) : [];
  return { unread, near }; }
// the design system a run reads, by its key in the store; packMe: the person whose own store keeps it, when it is the design system they
// uploaded themselves and the site has none shared (design.mjs sourceFor: theirs only, never another person's)
const packOf = (ctx, ds) => ({ packKey: ds?.key || null, ...(ds?.own && ctx.reach?.me ? { packMe: ctx.reach.me } : {}) });
// what a run's conversation knows of whose memory it is (the engine's recall reads it there)
// (me: the person's own id when the request's reach is personal: the run's store and the site's memory it reads are then theirs alone)
const memoryDoc = (ctx, pid, url) => ({ site: siteOf(url, ctx.profiles) || null, key: (ctx.siteKey ? ctx.siteKey(siteKeyOf(url, ctx.profiles)) : siteKeyOf(url, ctx.profiles)) || null, person: personOf(ctx.user), space: ctx.space || '', page: pid,
  ...(ctx.reach && !ctx.reach.shared && ctx.reach.me ? { me: ctx.reach.me } : {}) });
// How far a comment's change reaches (PROMPT-SCOPE-LEVELS.md): this element (as always), every block of the selection's name on every page of
// the site (the block's code), or the site's shared styles on every page. Changes at the last two levels are kept for the site, not the page,
// so every page of the site applies them on load: an EDS page's site is <org>/<site>; one made on a version branch (sl-*) stays with that
// branch's pages (<org>/<site>@<ref>) while main's show on every branch; elsewhere the hostname. One store per space, like the threads.
// variant: one variant of the block, its classes on the block element; kept to them by construction (scope.mjs). A look made in Stardust is a
// variant of one class, with what it is for (`look`): the canvas shows it on a copy of the instance it started from (`from`, that one's classes).
// new (only on a request, { fresh: true }): a new look of the block, from the pinned instance (`classes`, its own); the answer names it
// (<look class>) and the reach becomes that look's variant. Anywhere else a "new" reach is this page's (null).
export const LOOK = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const reachOf = (r, { fresh = false } = {}) => { if (!r || typeof r !== 'object' || !(fresh ? /^(block|variant|style|new)$/ : /^(block|variant|style)$/).test(r.level)) return null; const block = typeof r.block === 'string' && /^[a-z0-9-]{1,60}$/.test(r.block) ? r.block : null;
  const classes = Array.isArray(r.classes) ? r.classes.filter((c) => typeof c === 'string' && /^[a-z0-9][a-z0-9-]{0,60}$/.test(c)).slice(0, 8) : [];
  if ((r.level === 'block' || r.level === 'variant' || r.level === 'new') && !block) return null; if (r.level === 'new') return { level: 'new', block, ...(classes.length ? { classes } : {}) };
  if (r.level === 'variant' && !classes.length) return { level: 'block', block };
  const l = r.level === 'variant' && r.look && typeof r.look === 'object' && typeof r.look.class === 'string' && LOOK.test(r.look.class) && r.look.class.length <= 40 && classes.length === 1 && classes[0] === r.look.class ? r.look : null;
  const look = l && { class: l.class, note: clip(l.note, 240), from: (Array.isArray(l.from) ? l.from : []).filter((c) => typeof c === 'string' && /^[a-z0-9][a-z0-9-]{0,60}$/.test(c) && c !== l.class).slice(0, 8) };
  return r.level === 'variant' ? { level: 'variant', block, classes, ...(look ? { look } : {}) } : { level: r.level, block }; };
// how many tuners an entry keeps: the ones Stardust offers and the ones the person adds by hand
export const TUNERS_KEPT = 24;
// The changes of a version as they were saved: each with its ops, its reach and where its tuners stood (sliders: the entry that holds the
// set, the tuner's key selector|property, its value, its token), so a version can be opened as it was saved whatever was tuned since
const sliderOf = (x) => { const key = String(x?.key || ''); const i = key.lastIndexOf('|'); const property = key.slice(i + 1); if (i < 1 || !/^[\w-]{1,60}$/.test(String(x?.entry || ''))) return null;
  const tn = tunerList([{ selector: key.slice(0, i), property, ...(property === 'words' ? { kind: 'text' } : property === 'image' ? { kind: 'image' } : Object.hasOwn(TN_CHOICES, property) ? { kind: 'choice' } : {}), value: x.value, token: x.token }], 1, [], cleanHtml, true)[0];
  return tn && tn.value != null ? { entry: String(x.entry), key, value: tn.value, ...(tn.token ? { token: tn.token } : {}) } : null; };
const viewPatches = (raw) => (Array.isArray(raw) ? raw : []).slice(0, 400).map((x) => { const sliders = (Array.isArray(x.sliders) ? x.sliders : []).slice(0, TUNERS_KEPT).map(sliderOf).filter(Boolean);
  return { id: clip(x.id, 60), ops: Array.isArray(x.ops) ? x.ops.slice(0, 200) : [], ...(reachOf(x.reach) ? { reach: reachOf(x.reach) } : {}), ...(sliders.length ? { sliders } : {}) }; });
// What a page's comments hold as changes (each change's parts, and what a tuned one was made from): a route that keeps parts a client sends
// keeps these again as they are (cleanOps's held), and checks every other part
export const heldParts = (threads) => (Array.isArray(threads) ? threads : []).flatMap((t) => (t.entries || []).flatMap((e) => [...(e.proposal?.base || []), ...(e.proposal?.ops || [])]));
// A version's changes as a client sends them: a part the page's comments, the site's list or the page's versions already hold is kept as it is;
// any other part is checked as a change made by hand is (cleanOps: a style, words in place, a picture's attributes). One part refused: no
// version, and the reason ({ error })
const keptPatches = (raw, held) => { const patches = viewPatches(raw); for (const x of patches) { const cl = cleanOps(x.ops, held); if (cl.error) return { error: cl.error }; x.ops = cl.ops; } return { patches }; };
// The value lines of a change, as the page sends them (proposal/values): 12 at most, each { sel, prop, label, from, to }. A line is known by
// its selector and property (as a tuner is), so a selector is kept whole or its line left out; the rest is cut at 120 characters. Markup is
// refused: these are values and words, never a piece of a page
const VALUE_LINES = 12;
export function valuesOf(raw) { if (!Array.isArray(raw)) return { error: 'the values are a list of lines' }; const list = []; const text = (v) => (typeof v === 'string' || Number.isFinite(v) ? String(v) : '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  for (const x of raw) { if (!x || typeof x !== 'object') return { error: 'a value line is { sel, prop, label, from, to }' }; const l = Object.fromEntries(['sel', 'prop', 'label', 'from', 'to'].map((k) => [k, text(x[k])]));
    if (Object.values(l).some((v) => /<[a-z/!?]/i.test(v))) return { error: 'the values are plain text: no markup' };
    if (!l.sel || l.sel.length > 600 || !l.prop) continue; list.push({ sel: l.sel, prop: clip(l.prop, 120), label: clip(l.label, 120), from: clip(l.from, 120), to: clip(l.to, 120) }); if (list.length >= VALUE_LINES) break; }
  return { list }; }
// A comment whose part Stardust chose from the request's words (ask/route, rule part): the words, and what else could be meant ("Not this part?").
// Taken away (null) when the person chooses the part themselves
function chosenOf(raw) { if (!raw || typeof raw !== 'object' || raw.by !== 'words') return null; const others = (Array.isArray(raw.others) ? raw.others : []).filter((o) => o && typeof o === 'object').slice(0, 12)
    .map((o) => ({ label: clip(o.label, 80), selectors: (Array.isArray(o.selectors) ? o.selectors : []).filter((x) => typeof x === 'string' && x).slice(0, 12).map((x) => clip(x, 600)) })).filter((o) => o.label && o.selectors.length).slice(0, 3);
  return { by: 'words', words: clip(raw.words, 120), others }; }
// A move the agent asked for, as an entry of its thread: checked (moves.mjs), counted since the person's last request, a page marked known only
// when this server read it on the site. { entry } or { no: what the agent is told }
function moveEntry(t, args, { callId = null, list = null } = {}) { const move = moveOf(args); if (!move) return { no: 'That is not one of the moves: nothing was shown.' }; const no = movesIn(t.entries, move); if (no) return { no };
  if (move.move === 'page' && pageKnown(move.path, list)) move.known = true;
  const says = words(String(args.note || '').replace(/<[^>]*>?/g, ' ').replace(/\s+/g, ' '), 20).slice(0, 200); return { entry: { id: mkId('e'), author: 'stardust', text: says || moveSays(move), at: now(), move, ...(callId ? { callId } : {}) } }; }
// the list of a site's pages as this server read it, for a move to a page past those in its map (null: none, or it could not be read)
const siteList = async (store, url) => { const e = edsOf(url || ''); return e ? store.get(listKey(`${e.org}/${e.site}`)).catch(() => null) : null; };
// What a site's stylesheets give and write, for a view: read as ever, or (keep) kept a day, so the board opens on it. A read that failed, for
// one stylesheet of them too (missed), is never kept. again: "Try again", past the day's copy and past a failure remembered
const SITE_STYLES = (url) => `sitecss:${new URL(url).origin}`;
async function siteStyles(ctx, url, { keep = false, again = false } = {}) { const had = keep && !again ? await ctx.store.get(SITE_STYLES(url)).catch(() => null) : null; if (had?.site && had.inv && Date.now() - Date.parse(had.at) < 86400e3) return had;
  if (again) { const o = new URL(url).origin; const css = SITE_CSS.get(o), inv = SITE_INV.get(o); if (css && (!css.site || css.missed) && Date.now() - css.at > 5000) SITE_CSS.delete(o); if (inv && (!inv.inv.length || inv.missed) && Date.now() - inv.at > 5000) SITE_INV.delete(o); }
  const [site, inv] = await Promise.all([siteCssFor(url).catch(() => null), siteInventory(ctx, url).catch(() => [])]); const o = new URL(url).origin; const missed = (SITE_CSS.get(o)?.missed || 0) + (SITE_INV.get(o)?.missed || 0); const got = { at: now(), site, inv, ...(missed ? { missed } : {}) };
  if (keep && site && inv.length && !missed) await ctx.store.put(SITE_STYLES(url), got, { ttl: 86400 }).catch((e) => console.error('[site css]', e?.message || e)); return got; }
// The site's design system as Stardust reads it here (design/state's answer), and the pack behind it
async function designStateOf(ctx, url) { const e = edsOf(url); const site = e ? `${e.org}/${e.site}` : null;
  const ds = await designOf(ctx, sourceFor(ctx, url, ctx.ghToken)).catch((er) => ({ state: 'error', error: er.message })); const up = site ? (await ctx.store.get(uploadKey(site))) || (ds.own && ctx.ownStore ? await ctx.ownStore.get(uploadKey(site)) : null) : null;
  return { ds, state: { site, state: ds.state, ...(designNote(ds) ? { note: designNote(ds, { made: 'What Stardust makes' }) } : {}), from: ds.from || null, ...(ds.own || (ds.from === 'upload' && ctx.reach && !ctx.reach.shared) ? { mine: true } : {}), sha: ds.sha ? ds.sha.slice(0, 7) : null, tokens: ds.pack?.tokens.length || 0, contracts: Object.keys(ds.pack?.components || {}).length, name: /^name:\s*"?([^"\n]+)/m.exec(ds.pack?.design?.frontMatter || '')?.[1] || null,
    upload: up ? { by: up.by, at: up.at, files: Object.keys(up.files || {}).length, sha: up.sha.slice(0, 7) } : null } }; }
// every block of the site: the design system's (its contracts) and those its pages use (the site's map), each with the pages it is on
const siteBlocksOf = (ds, rec) => { const comps = ds.pack?.components || {}; const where = rec?.where || {}; const names = [...new Set([...Object.keys(comps), ...Object.keys(rec?.usage || {}).filter((n) => !/^(section-)?metadata$/.test(n))])].sort();
  return names.map((name) => ({ name, title: clip(comps[name]?.contract?.title || '', 120), design: !!comps[name], where: (where[name] || []).slice(0, 30) })); };
// What is kept of a site's pages: its map, and the list of its pages (the site's, else the person's own: a list a browser sent is for the one who
// sent it). From the store only: nothing is read from the site. Throws when the store cannot be read, so that is never told as "no pages"
async function siteKept(ctx, site, url) { const [map, shared] = await Promise.all([ctx.store.get(mapKey(site)), ctx.store.get(listKey(site))]); const list = shared?.rows?.length || !ctx.ownStore ? shared : (await ctx.ownStore.get(listKey(site))) || shared; const rec = map?.usage ? map : null; return { map: rec, list, pages: pagesKnown(rec, list, pathOf(url)) }; }
const NOT_KEPT = 'What Stardust keeps of this site could not be read just now. Try again.';
// The site's foundation (foundation.mjs) as found, or a draft's: the design system's tokens and what the site's stylesheets write
async function foundationFor(ctx, url, { draft = null, keep = false, again = false } = {}) { const e = edsOf(url);
  let pack = null, texts = {}, of = null, own = null;
  if (typeof draft === 'string' && DRAFT_ID.test(draft)) { const d = await draftStore(ctx).get(ctx.siteKey(`${e.org}/${e.site}`), draft); if (!d) return { error: 'No such draft.', status: 404 }; pack = parsePack(new Map(Object.entries(d.files || {})), ''); texts = d.files || {}; own = d.css || null; of = { draft: d.id, name: d.name, version: d.version }; }
  else { const ds = await designOf(ctx, sourceFor(ctx, url, ctx.ghToken)).catch((er) => ({ state: 'error', error: er.message })); pack = ds.pack || null; of = { state: ds.state, ...(ds.sha ? { sha: ds.sha.slice(0, 7) } : {}) };
    // (its files as they are written, where they can be read again: a reference in DESIGN.md's front matter is not in the parsed pack)
    if (pack) { texts = await textsOf(ctx, sourceFor(ctx, url, ctx.ghToken), ds).catch(() => ({})); if (!Object.keys(texts).length) texts = { 'DESIGN.md': JSON.stringify(pack.design || {}), ...Object.fromEntries(Object.entries(pack.components || {}).map(([n, c]) => [`components/${n}.json`, `${JSON.stringify(c.contract || {})}\n${c.doc || ''}`])) }; } }
  const { site, inv, at, missed } = await siteStyles(ctx, url, { keep, again });
  return { of, foundation: foundationOf({ pack, texts, site, inv: own ? inDraft(inv, own) : inv }), css: { read: !!site, properties: Object.keys(site?.vars || {}).length, declarations: inv.length, ...(missed && keep ? { part: true } : {}), ...(keep ? { at } : {}) }, read: !!(pack || site || inv.length) }; }
// ---------- a question answered in a card (answer.mjs, docs/AGENT.md "Answers") ----------
// What the site pack holds, read side by side, each within its time: what fails or takes too long is said as not read, never as nothing
// what this page has of usage data, for an answer: what was read and kept, or why there is none (`said`: what the reading of it said here)
async function usageSaid(ctx, page, said) { const d = await ctx.store.get(`variantsdata:${page.id}${ctx.space ? `:${ctx.space}` : ''}`).catch(() => null); return d?.facts ? { has: true, visits: d.facts.sampled || 0, days: d.facts.days || 0 } : { has: false, why: said === 'read' ? '' : clip(said, 200) }; }
async function readForAnswer(ctx, page, url, t, { project = null } = {}) { const ms = Number(ctx.env?.SL_ANSWER_READ_MS) || 4000; const failed = []; const mem = memoryFor(ctx); const site = siteOf(url, ctx.profiles); const eds = edsOf(url);
  const within = async (name, fn) => { let timer; try { return await Promise.race([fn(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('took too long')), ms); })]); } catch (e) { console.error('[answer]', name, e?.message || e); failed.push(name); return null; } finally { clearTimeout(timer); } };
  const key = ctx.siteKey ? ctx.siteKey(siteKeyOf(url, ctx.profiles)) : siteKeyOf(url, ctx.profiles);
  // (one read of the site for both: the styles need its map to know its blocks, and wait for it rather than reading the site a second time)
  const mapped = eds ? siteRecord(ctx.store, url) : null; mapped?.catch(() => {});
  const open = eds && typeof project === 'string' && DRAFT_ID.test(project) ? project : null;
  const [records, agreed, map, styles, threads, draft] = await Promise.all([
    within('what they did on the site before', async () => { const pages = site ? (await mem.sitePages(site)).map((p) => p.pid) : []; return mem.records({ site, pages: [...new Set([...pages, page.id])] }); }),
    within('what is agreed for the site', async () => (key ? mem.siteItems(key) : [])),
    eds ? within("the site's pages", async () => { const r = await mapped; if (!r?.pages) throw new Error('no page read'); return r; }) : null,
    eds ? within("the site's styles", async () => { await mapped; const f = await foundationFor(ctx, url, { draft: open }); if (f.error) throw new Error(f.error); if (!f.read) throw new Error('nothing read'); return f.foundation; }) : null,
    within("this page's changes", () => loadThreads(ctx, page.id)),
    open ? within('the draft that is open', async () => { const d = await draftStore(ctx).get(ctx.siteKey(`${eds.org}/${eds.site}`), open); if (!d) throw new Error('no such draft'); return { name: d.name, version: d.version, notes: (d.versions || []).map((v) => v.note).filter(Boolean) }; }) : null]);
  // (each colour of the site's stylesheets with the blocks that write it: read already, for the styles)
  const uses = styles ? await siteInventory(ctx, url).then(colourUses).catch(() => null) : null;
  return { failed, read: { records, agreed, content: map?.content, pages: map?.pages, blocks: Object.fromEntries(Object.entries(map?.usage || {}).map(([n, x]) => [n, Number(x?.total ?? x) || 0])), styles, ...(uses ? { uses } : {}), ...(draft ? { draft } : {}), threads: (threads || []).filter((x) => x.id !== t.id) } }; }
const colourUses = (inv) => { const by = {}; for (const d of inv) { if (d.group !== 'colour') continue; for (const k of d.value.match(/var\(\s*--[\w-]+|#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi) || []) { const f = /^blocks\/([^/]+)\//.exec(d.file)?.[1] || d.file; (by[k] ||= {})[f] = (by[k][f] || 0) + 1; } } return by; };
// The route `answer`: the question in a thread of its own kind (or the one it goes on in), then what answers it, streamed: { thread }, { tool }
// for what is read, { result, entry, thread } or { error }. A question that needs visitors' numbers is the usage data's to answer, as in a comment
async function answerRoute(ctx, page, body) { const pid = page.id; const url = body.url; const refs = Array.isArray(body.refs) ? body.refs.slice(0, 20).map(String) : []; const text = clip(body.text, 2000).trim(); if (!text) return err('Ask a question.');
  const part = body.part && typeof body.part === 'object' && typeof body.part.selector === 'string' && body.part.selector ? { selector: clip(body.part.selector, 300), label: clip(body.part.label, 80) } : null;
  const pk = refs.length ? await boardPack(ctx, body.board, refs, 20) : null; if (refs.length && !pk.refs.length) return err('Those attachments are no longer there.', 404); const shown = await refsShown(ctx, body.board, pk);
  // (the files kept as this page's sources, read as those of the question; one that is gone says nothing)
  const own = refs.length || !Array.isArray(body.sources) ? null : await boardPack(ctx, body.board, body.sources.slice(0, 3).map(String)).catch(() => null);
  let threads, t; const none = await onThreads(ctx, pid, async (list) => { threads = list;
    if (body.threadId != null) { t = threads.find((x) => x.id === body.threadId && x.kind === 'answer'); if (!t) return err('no such answer', 404); }
    else { t = { id: mkId('t'), sourceId: null, kind: 'answer', selector: 'main', label: 'This page', quiet: false, createdAt: now(), resolved: false, entries: [] }; threads.push(t); }
    // (sent again after a failure: the question is there already)
    const last = t.entries.at(-1); if (!(last?.author === 'designer' && last.text === text)) t.entries.push({ id: mkId('e'), author: 'designer', text, at: now(), ...(shown.length ? { refs: shown } : {}), ...(part ? { part } : {}) });
    t.busy = { at: now(), agent: null }; await saveThreads(ctx, pid, threads); return null; }); if (none) return none;
  const run = async function* () { yield { type: 'thread', thread: t };
    const src = refs.length ? null : await sourceOf(ctx, url, body.dataFrom); if (src && (await hasKey(ctx, url, src)) && (await whoAnswers(ctx, { text, thread: { entries: t.entries.slice(0, -1) } })) === 'optel') { yield { type: 'tool', label: 'Reading the usage data' };
      let said = null; for await (const ev of optelReply(ctx, page, body, t, threads, text, src, (e) => ({ answer: { about: 'site', first: firstSentence(e.text), facts: [], sources: [{ id: 'usage', title: `Usage data${e.figure?.days ? ` · ${e.figure.days} days` : ''}`, kind: 'usage' }], show: null } }))) { if (ev.type === 'result') said = ev.entry; yield ev; } if (said) await kept(said); return; }
    yield { type: 'tool', label: 'Reading the guide' }; const guide = guidePack(text); yield { type: 'tool', label: 'Reading what is known about this site' }; const { read, failed } = await readForAnswer(ctx, page, url, t, { project: body.project }); read.usage = await usageSaid(ctx, page, body.usage); if (own?.refs.length) read.sources = own.refs.map((x) => x.label);
    const got = await answerFor(ctx, { text, thread: t, page: `${page.name || ''} ${pathOf(url)}`.trim(), part, guide, site: sitePack({ text, read, failed, now: nowOf(body.now, body.waiting) }), refs: pk?.content || own?.content || [] }); noteLlm(ctx, got.done, modelFor(ctx, 'stardust.answer').effort);
    const e = { id: mkId('e'), author: 'stardust', text: got.text, at: now(), answer: got.answer };
    const out = await onThreads(ctx, pid, async (list) => { if (!caughtUp(threads, t, list)) return { type: 'error', message: DELETED }; t.about = got.answer.about; delete t.busy; t.entries.push(e); await saveThreads(ctx, pid, threads); return { type: 'result', entry: e, thread: t }; });
    yield out; if (out.type === 'result') await kept(e); };
  // (a record of what was asked and what was said; without a key: it is no choice of theirs, so nothing is assumed from it)
  const kept = (e) => keepRecord(ctx, page, url, { action: 'question', step: 'answered', says: text, answer: { title: clip(e.answer.first, 160), output: 'answer' }, ref: { thread: t.id }, changes: [] });
  return { stream: (async function* () { try { yield* run(); } catch (e) { console.error('[answer]', pid, e?.message || e); yield { type: 'error', message: clip(e?.message || e, 300) }; }
    finally { await onThreads(ctx, pid, async (list) => { const x = list.find((y) => y.id === t.id); if (x?.busy) { delete x.busy; await saveThreads(ctx, pid, list); } }).catch(() => {}); } })() }; }
// ---------- the engine's host (engine.mjs, GENERATION.md C4) ----------
// What the engine's make tools do in Stardust: each look or change becomes an ordinary proposal in the thread, with the server's checks
// (newLook's naming, scope.mjs, cleanCss, the design system's rules), whatever the model wrote. A page's writes take turns (the model
// calls tools in parallel); a call replayed after a restart finds its entry by its call id instead of making a second one.
// (a turn that is never given back, a Worker's request cancelled in the middle of it, must not stop every later write on its page: when nothing
// moved in the line for TURN_MS, far longer than any turn is held, the one right behind the turn that is stuck goes on, and the log says so. The
// others still wait for the one before them; twice as long when that one never had its turn, since it may have been cancelled as it waited.
// The clock is the waiting request's own: a cancelled request's timers do not run)
const TURN_MS = 25e3; let turnMs = TURN_MS; export const turnLimit = (ms = TURN_MS) => { turnMs = ms; }; // (a test's shorter wait)
const lines = new Map(); // key → { last: the last in the line, { begun, done }; at: when the line last moved }
const myTurn = (line, before, key) => new Promise((go) => { let timer; const look = () => { const left = line.at + (before.begun ? turnMs : 2 * turnMs) - Date.now(); if (left > 0) { timer = setTimeout(look, before.begun ? left : Math.min(left, turnMs)); return; }
  line.at = Date.now(); console.error(`[turn] ${key}: a turn was not given back in ${turnMs / 1000} s, so the next one went on`); go(); }; before.done.then(() => { clearTimeout(timer); go(); }); look(); });
const locked = (key, fn) => { const line = lines.get(key) || { last: null, at: Date.now() }; lines.set(key, line); const before = line.last; const me = { begun: false, done: null };
  const run = (before ? myTurn(line, before, key) : Promise.resolve()).then(() => { me.begun = true; line.at = Date.now(); return fn(); });
  me.done = run.then(() => {}, () => {}).then(() => { line.at = Date.now(); if (line.last === me) lines.delete(key); }); line.last = me; return run; };
// A page's comments are one value in the store: whoever changes one of them reads the whole list and writes it back. So the writes on a page
// take turns, under one key (its space and its page): the routes that change a comment (TURNS, held for the request), what a reply writes when
// its answer is in, and the engine's tools. A reply takes its turn only to write, never while the model works, and reads the list again there
// (caughtUp); a tool reads the site before its turn (readAhead). Turns are kept in this process's memory. On the Node host that is all of
// them. On a Worker the engine's tools run in its Durable Object and the routes in the Worker, each with turns of its own: they do NOT take
// turns with each other there, nor do two copies of the Worker, and a slider kept while a tool writes can be lost
const replacesOf = (body) => { const ids = (Array.isArray(body.replaces) ? body.replaces : []).filter((x) => typeof x === 'string').slice(0, 20); return ids.length ? { replaces: ids } : {}; };
const pageTurn = (space, pid) => `${space || ''}|${pid}`;
const onThreads = (ctx, pid, fn) => locked(pageTurn(ctx.space, pid), async () => fn(await loadThreads(ctx, pid)));
const turnOf = (key) => new Promise((got) => { locked(key, () => new Promise((end) => { got(end); })); });
const TURNS = new Set(['analyse', 'threads', 'thread/add', 'thread/selectors', 'thread/resolve', 'thread/delete', 'thread/fix', 'show', 'block/pick', 'use', 'reset', 'edit/keep', 'proposal/tune', 'proposal/values', 'page/written', 'variants/revert', 'variants/duplicate']);
// the comments deleted here: a reply that ends after its comment was deleted keeps nothing. (A comment that is only missing from the list, a
// store that reads a value as it was a moment ago, is not deleted: the reply's own copy of it stands)
const GONE = new Set(); const gone = (id) => { GONE.add(id); if (GONE.size > 1000) GONE.delete(GONE.values().next().value); };
// A reply's comment and its list brought up to what is stored now, in place, so what was written while the model worked (a slider, a switch,
// words on another comment) stays: the reply then changes its own comment only. What the reply wrote itself and the store does not show yet is
// kept (an edit by hand, ed…, or a stretch from Figma, fs…, that is gone was taken back). null: the comment was deleted meanwhile
function caughtUp(threads, t, list) { const now = list.find((x) => x.id === t.id); if (!now && GONE.has(t.id)) return null;
  if (now) { const mine = t.entries.filter((e) => !now.entries.some((x) => x.id === e.id) && !/^(ed|fs)/.test(e.id)); for (const k of Object.keys(t)) if (!(k in now)) delete t[k];
    Object.assign(t, now, mine.length ? { entries: [...now.entries, ...mine].sort((a, b) => String(a.at).localeCompare(String(b.at))) } : {}); }
  delete t.busy; threads.splice(0, threads.length, ...(now ? list.map((x) => (x.id === t.id ? t : x)) : [...list, t])); return t; }
const DELETED = 'The comment was deleted while Stardust answered: nothing was kept.';
// runs: where the list of open runs is kept (default the store; a Worker's Durable Object passes its own storage, strongly consistent, since
// a stale read of KV right after a restart could drop runs from the list and leave them unsettled)
// how a page's site writes its blocks (usage.mjs), read when first asked and kept a day
async function siteRecord(store, url, get = globalThis.fetch) { const e = edsOf(url || ''); if (!e) return null; let u; try { u = new URL(url); } catch { return null; }
  return (await siteUsage({ store }, `${e.org}/${e.site}`, u.origin, u.pathname, { fetch: get }).catch(() => null)) || null; }
async function usageForUrl(store, url, get = globalThis.fetch) { return (await siteRecord(store, url, get))?.usage || null; }
// a page of the site as authored, its sections numbered (variant.mjs): kept ten minutes, for the run that reads it again and again
const SECTIONS = new Map();
async function pageSections(url, path, get = globalThis.fetch) { let u; try { const o = new URL(url).origin; const p = String(path || '/'); if (!/^\/(?!\/)[^\s<>"']*$/.test(p)) return null; u = new URL(`${p === '/' ? '/index' : p.replace(/\/$/, '').replace(/\.html$/, '')}.plain.html`, o); if (u.origin !== o) return null; } catch { return null; }
  const had = SECTIONS.get(u.href); if (had && Date.now() - had.at < 600e3) return had.sections;
  let r; try { r = await get(u.href, { signal: AbortSignal.timeout(8000) }); } catch { return null; } if (!r?.ok || (r.redirected && r.url && new URL(r.url).origin !== u.origin)) return null; const sections = sectionsOf(await r.text());
  SECTIONS.set(u.href, { at: Date.now(), sections }); if (SECTIONS.size > 200) SECTIONS.delete(SECTIONS.keys().next().value); return sections; }
// the looks made in a variants run (make_look), each its last version: { block, class, note, css, js }
const runLooks = (entries) => { const m = new Map(); for (const e of entries || []) { const pr = e.proposal; if (!pr?.reach?.look?.class || pr.replacedBy || !pr.reach.block) continue;
  m.set(`${pr.reach.block} ${pr.reach.look.class}`, { block: pr.reach.block, class: pr.reach.look.class, note: pr.reach.look.note || pr.note || '', css: (pr.ops || []).filter((o) => o.op === 'style').map((o) => o.css).join('\n'), js: (pr.ops || []).filter((o) => o.op === 'script').map((o) => o.js).join('\n'), ...(e.given ? { given: true } : {}) }); }
  return [...m.values()]; };
// the blocks made in a variants run (make_block), each its last version: { name, title, note, css, js, contract, md, sample }
const runBlocks = (entries) => { const m = new Map(); for (const e of entries || []) { const pr = e.proposal; if (!pr?.block?.name || pr.replacedBy) continue;
  m.set(pr.block.name, { name: pr.block.name, title: pr.block.title || '', note: pr.block.note || '', css: (pr.ops || []).filter((o) => o.op === 'style').map((o) => o.css).join('\n'), js: pr.block.js || '', contract: pr.block.contract || null, md: pr.block.md || '', sample: pr.block.sample || '' }); }
  return [...m.values()]; };
export const variantsMade = (entries) => ({ looks: runLooks(entries), blocks: runBlocks(entries) });
// a run with the creator's browser behind it (the extension streams it and answers its reads: BROWSER.md, "Reads during a run"): its reads
// of the page's own site go to that browser first, the server's own read the fallback
export const relayOf = (body) => (body?.relay === true ? { relay: true } : {});
// The relays of this server's runs, counted (BROWSER.md step 7, what the browser move changes): asked of the browser, answered, refused (the
// server then tried), and timed out (relayMs, the run went on without that page), with the time the runs waited for them. A host reads it to
// measure a run before and after (the Node host's meter)
export const relayMeter = { asked: 0, answered: 0, refused: 0, timedOut: 0, waitMs: 0 };
// The site's own CSS (site-css.mjs): its custom properties, its button, its fonts. Read from the site once and kept ten minutes where it was
// read (an Edge Delivery site only: the server reads no other host's files for this); where the server cannot read it (a site behind a
// login), what the creator's browser saw on the page's root (seen: "--name: value" lines) stands in. null: nothing of it is known.
const SITE_CSS = new Map();
export async function siteCssFor(url, get = globalThis.fetch, seen = '') { let origin; try { origin = new URL(url).origin; } catch { return null; }
  const had = SITE_CSS.get(origin); let site = had && Date.now() - had.at < (had.site && !had.missed ? 600e3 : 60e3) ? had.site : undefined;
  if (site === undefined) { const missed = []; site = edsOf(url) ? await readSiteCss(get, url, { missed }).catch(() => null) : null; if (site) { const { files, ...kept } = site; site = kept; }
    SITE_CSS.set(origin, { at: Date.now(), site, missed: missed.length }); if (SITE_CSS.size > 200) SITE_CSS.delete(SITE_CSS.keys().next().value); }
  return site || siteFromVars(seen); }
// what a run on a new block says first when the site's design system was not read (F38): what could not be read and why, what the block is
// made on instead, and how to give the design system. '' when it was read.
export function designUnreadSays(ds, site) { if (!ds || ds.state === 'read') return ''; const n = Object.keys(site?.vars || {}).length;
  const on = n ? `made on the ${n} custom properties the site's own CSS defines${site.button ? ', and on its button' : ''}` : "made on the page's styles alone, and may not match the site: the site's own CSS could not be read either";
  // a token GitHub refuses, or one that cannot read the repository: what was checked and where to replace the token, in the words every run
  // uses for it (design.mjs designNote), so the thread and the toast say one thing
  const note = designNote(ds, { made: 'This block' }); if (note) return `${note} It is ${on}.`;
  const why = ds.state === 'none' ? "This site has no design system Stardust can read (no design/ folder in its repository)" : ds.state === 'error' ? `The site's design system could not be read (${clip(ds.error || 'an error', 160)})` : "The site's design system (its design/ folder) could not be read: Stardust has no GitHub token for this site's repository";
  const how = ds.state === 'none' ? '' : " To make it on the design system itself, add your GitHub token in the extension's options, or upload design/ (the menu's Design system), then ask again.";
  return `${why}. This block is ${on}.${how}`; }
// the same in a line, for the toast that shows when the run starts (the thread keeps the whole sentence)
export function designUnreadBrief(ds, site) { if (!ds || ds.state === 'read') return ''; const css = Object.keys(site?.vars || {}).length > 0;
  if (!css) return "Neither the site's design system nor its CSS could be read: this block may not match the site. More in its thread.";
  return ds.state === 'none' ? "This site has no design system: this block is made on what the site's own CSS defines." : "The site's design system could not be read: this block is made on what the site's own CSS defines. Why, and how to give it, is in its thread."; }
// a version's values as the card says them: from the site where the draft had none (var(--x) followed), and the name a token would have if it said
// the colour it holds now (rename)
function sitedValues(r, vars) { const pack = parsePack(new Map(Object.entries(r.draft.files || {})), ''); const at = new Map(pack.tokens.map((t) => [t.path, t.css])); const paths = pack.tokens.map((t) => t.path);
  const solid = (v) => { let x = v; for (let i = 0; i < 4; i += 1) { const m = /^var\(\s*(--[\w-]+)\s*\)$/.exec(String(x || '').trim()); if (!m) return x; x = vars[m[1]]; } return x; };
  return (r.values || []).map((v) => { const from = v.from ?? solid(vars[at.get(v.token)]) ?? null; const rename = from == null ? null : renameOf(v.token, solid(v.to), paths); if (rename) paths.push(rename); return { ...v, from, ...(rename ? { rename } : {}) }; }).filter((v) => v.from !== v.to); }
// What the site's stylesheets write for its design (design-inventory.mjs): the shared ones and each block's own, read from the site (an Edge
// Delivery site only) and kept ten minutes where they were read. [] when none could be read (a site behind a login: the request then
// changes the draft alone, and says so).
const SITE_INV = new Map();
export async function siteInventory(ctx, url, get = globalThis.fetch) { const e = edsOf(url || ''); if (!e) return []; const origin = new URL(url).origin; const had = SITE_INV.get(origin); if (had && Date.now() - had.at < (had.inv.length && !had.missed ? 600e3 : 60e3)) return had.inv;
  const rec = await siteRecord(ctx.store, url, get).catch(() => null); const blocks = [...new Set(['header', 'footer', ...Object.keys(rec?.usage || {}), ...Object.keys(rec?.where || {})])]; // (the header and the footer are blocks of every page, though no page's content names them)
  const missed = []; const inv = inventoryOf(await readSiteSheets(get, origin, blocks, { missed }).catch(() => [])); SITE_INV.set(origin, { at: Date.now(), inv, missed: missed.length }); if (SITE_INV.size > 50) SITE_INV.delete(SITE_INV.keys().next().value); return inv; }
export function engineHost(store, env = {}, { runs = store, fetch: get = globalThis.fetch, relayMs = 20000, db = env?.SL_MEMORY?.prepare ? env.SL_MEMORY : null } = {}) {
  // (what a run writes of a site behind a login is kept for its time, as a request's is: retention.mjs)
  // (and the person's own when the request that started it was in a personal reach: doc.memory.me, site-access.mjs)
  const storeOf = (doc) => (doc?.memory?.me ? personalStore(store, { me: doc.memory.me, space: doc.space || '' }) : store);
  const ctxOf = (doc) => ({ store: storeFor({ store: storeOf(doc), env, db }, doc.url), env, space: doc.space || '', runs, db });
  // What each thread's run wrote, in memory where the engine runs, for the request that follows it (progress): read by RPC on a Worker,
  // since the thread in KV can be read stale from another location for up to a minute. Lost with an eviction: the request then reads KV.
  const feed = new Map(); const keyOf = (o) => `${o.space || ''}|${o.pageId}|${o.threadId}`;
  const wrote = (o, entry, thread, doneSub = null) => { const k = keyOf(o); const f = feed.get(k) || { seq: 0, items: [], doneSub: null }; if (entry) { f.seq += 1; f.items = [...f.items, { seq: f.seq, entry }].slice(-200); }
    if (thread) f.thread = thread; if (doneSub != null) f.doneSub = doneSub; feed.set(k, f); };
  // A site the server cannot read (behind a login: a 401, a 403, an answer from the login it redirects to): the creator's browser, which has the
  // login, reads it for the run. The read waits here; the request following the run sees it in progress and streams it to the overlay, which
  // fetches the path and answers on engine/relay. relayMs at most, then nothing (the run goes on without that page).
  const relays = new Map();
  const relay = (doc, path) => new Promise((resolve) => { const id = mkId('rl'); const t0 = Date.now(); relayMeter.asked += 1;
    const t = setTimeout(() => { relays.delete(id); relayMeter.timedOut += 1; relayMeter.waitMs += Date.now() - t0; resolve(null); }, relayMs);
    relays.set(id, { key: keyOf(doc), path, resolve: (a) => { clearTimeout(t); relays.delete(id); relayMeter.waitMs += Date.now() - t0; if (a && a.status !== 401 && a.status !== 403 && a.status < 500) relayMeter.answered += 1; else relayMeter.refused += 1; resolve(a); } }); });
  const relayAnswer = (id, a) => { const r = relays.get(String(id || '')); if (!r) return false;
    r.resolve(a && typeof a.body === 'string' ? { status: Number(a.status) || 200, body: a.body.slice(0, 800000), type: String(a.type || 'text/html').slice(0, 100) } : null); return true; };
  const blocked = (r, origin) => !r || r.status === 401 || r.status === 403 || (r.redirected && !!r.url && new URL(r.url).origin !== origin);
  const fetchFor = (doc) => async (u, init = {}) => { let origin = null; try { origin = new URL(doc.url).origin; } catch {} const x = new URL(u);
    // relay first, when the browser is there: what it answers is the read, unless it is refused too (then the server tries)
    if (doc.relay && origin && x.origin === origin) { const a = await relay(doc, `${x.pathname}${x.search}`); if (a && a.status !== 401 && a.status !== 403 && a.status < 500) return new Response(a.body, { status: a.status, headers: { 'content-type': a.type } }); }
    let r = null; try { r = await get(u, init); } catch {}
    if (!blocked(r, x.origin) || !origin || x.origin !== origin || doc.relay) return r || new Response('', { status: 502 });
    const a = await relay(doc, `${x.pathname}${x.search}`); if (a && a.status < 400 && refusalOf(r, x.origin)) markProtected({ store, db, env }, doc.url).catch(() => {}); // (refused here for want of a login, read by the person's browser: a site behind one. A read that failed, a 403 or a redirect to another host of the site says nothing)
    return a ? new Response(a.body, { status: a.status, headers: { 'content-type': a.type } }) : r || new Response('', { status: 502 }); };
  const progress = (o, since = 0) => { const f = feed.get(keyOf(o)); const k = keyOf(o); const rl = [...relays.entries()].filter(([, r]) => r.key === k).map(([id, r]) => ({ id, path: r.path }));
    return f || rl.length ? { items: (f?.items || []).filter((i) => i.seq > since), seq: f?.seq || 0, thread: f?.thread || null, doneSub: f?.doneSub ?? null, relays: rl } : null; };
  const pack = async (doc) => (doc.packKey ? (doc.packMe ? personalStore(store, { me: doc.packMe, space: doc.space || '' }) : storeOf(doc)).get(doc.packKey) : null);
  // the site's own CSS: the one the request read (doc.site), else read here, through the creator's browser where the server is refused
  const siteCss = async (doc) => (doc.site !== undefined ? doc.site : siteCssFor(doc.url, fetchFor(doc)).catch(() => null));
  // what read_design answers on a site whose design system was not read: what its own CSS gives every page
  const siteText = async (doc) => siteCssText(await siteCss(doc));
  // how the doc's site writes its blocks (usage.mjs), read when first asked and kept a day
  // (in a variants run, with the page's own blocks counted in: its sections are the site's, whether or not the site's map read the page)
  const usageFor = async (doc) => { const u = await usageForUrl(storeOf(doc), doc.url, get); if (doc.kind !== 'variants') return u;
    const own = doc.ownPlain || (await sectionsFor(doc, doc.path).catch(() => null))?.join('\n'); return own ? withPage(u, own) : u; };
  // (one made in Stardust: the content it was made with)
  const examples = async (doc, block) => { const name = String(block || '').toLowerCase(); const m = Array.isArray(doc.made) ? doc.made.find((x) => x.name === name && x.sample) : null; return m ? madeAsText(m) : examplesText(await usageFor(doc), name); };
  // the site's own content for some words (usage.mjs, read with the site's pages), and another page's sections (variant.mjs)
  const content = async (doc, query) => { const r = await siteRecord(storeOf(doc), doc.url, get); if (!r?.content?.length) return 'The site\'s pages could not be read: use the page\'s own content.'; return contentText(findContent(r.content, String(query || '')), clip(query, 120)); };
  // a page's sections: the page's own as the creator's browser sent them (doc.ownPlain), any other read here, else by the browser (fetchFor)
  const sectionsFor = async (doc, path) => (path === doc.path && doc.ownPlain ? sectionsOf(doc.ownPlain) : pageSections(doc.url, path, fetchFor(doc)));
  const sections = async (doc, path) => { const secs = await sectionsFor(doc, path); return secs ? `The sections of ${path} (copy one whole with {"page": "${path}", "section": n}):\n${sectionsText(secs, { max: 3000 })}` : `Nothing could be read at ${path}.`; };
  // What a call needs of the site (its map, sections of its pages, its CSS) is read before the page's turn is taken, never inside it: a read is
  // 8 s a page here, relayMs when the person's browser is asked, and every other write on the page would wait for it. In its turn the call
  // knows only what was read here: a page that is not in `pages`, or is null there, could not be read
  const readAhead = async (doc, kind, args) => { const record = () => siteRecord(storeOf(doc), doc.url, get).catch(() => null); const read = (path) => sectionsFor(doc, path).catch(() => null); const variants = doc.kind === 'variants';
    if (kind === 'move') return args?.move === 'page' && doc.moves === true ? (await record(), { list: await siteList(storeOf(doc), doc.url) }) : {}; // (the map read first when there is none: its list comes with it)
    if (kind === 'plans') return { total: (await read(doc.path))?.length || 0 };
    if (kind === 'block' || kind === 'direction' || (kind === 'look' && doc.newBlock)) return { css: await siteCss(doc) };
    if (!['variant', 'newpage', 'place'].includes(kind) && !(kind === 'look' && variants)) return {};
    const own = kind === 'variant' || variants ? await read(doc.path) : null; if (kind === 'variant' && !own?.length) return { own };
    let plan = null; if (kind === 'variant') { try { plan = typeof args?.sections === 'string' ? JSON.parse(args.sections) : args?.sections; } catch {} plan = Array.isArray(plan) ? plan : plan?.sections; }
    const paths = [...new Set((Array.isArray(plan) ? plan : []).slice(0, 30).map((x) => x?.page).filter((x) => typeof x === 'string' && x !== doc.path))];
    const [rec, ...pages] = await Promise.all([record(), ...paths.map(read)]); const all = doc.ownPlain || own?.join('\n');
    return { own, record: rec, usage: variants && all ? withPage(rec?.usage || null, all) : rec?.usage || null, pages: new Map([[doc.path, own], ...paths.map((x, n) => [x, pages[n]])]) }; };
  const made = async (doc, kind, args, callId) => make(doc, kind, args, callId, await readAhead(doc, kind, args));
  // An attempt that left nothing (refused by a check, or sent again as it was) says why in the server's log and on its thread, the last ten:
  // what a run lost its time on can be read afterwards.
  const make = (doc, kind, args, callId, had) => locked(pageTurn(doc.space, doc.pageId), async () => {
    const seq = () => feed.get(keyOf(doc))?.seq || 0; const was = seq(); const r = await makeOne(doc, kind, args, callId, had); if (seq() !== was || r.dup) return r;
    const why = clip(r.text, 600); const what = clip(args?.name || args?.class || args?.block || args?.title || '', 60); console.log(`[engine] ${kind}${what ? ` ${what}` : ''}: nothing made. ${why}`);
    const ctx = ctxOf(doc); const threads = await loadThreads(ctx, doc.pageId); const t = threads.find((x) => x.id === doc.threadId); if (t) { t.refused = [...(t.refused || []), { at: now(), kind, ...(what ? { what } : {}), why }].slice(-10); await saveThreads(ctx, doc.pageId, threads); }
    return r; });
  const makeOne = async (doc, kind, args, callId, had) => {
    const ctx = ctxOf(doc); const threads = await loadThreads(ctx, doc.pageId); const t = threads.find((x) => x.id === doc.threadId); if (!t) return { text: 'The thread is gone: nothing was made.' };
    const dup = t.entries.find((e) => (e.proposal?.callId ?? e.newPage?.callId ?? e.handoff?.callId ?? e.variant?.callId ?? e.plan?.callId ?? e.plans?.callId ?? (e.move && e.callId)) === callId); if (dup) return { dup: true, text: dup.move ? 'Already asked for. Go on.' : `Already made: ${dup.text}` };
    // something shown in Stardust's own interface (moves.mjs): an entry of the thread, which the overlay runs and which stays as the record of it
    if (kind === 'move') { if (doc.moves !== true) return { text: 'Moves are not available here.' }; const m = moveEntry(t, args, { callId, list: had.list || null }); if (m.no) return { text: m.no };
      t.entries.push(m.entry); await saveThreads(ctx, doc.pageId, threads); wrote(doc, m.entry, t); return { text: m.entry.move.move === 'page' && !m.entry.move.known ? 'Offered as a button: the person goes there if they want. Go on.' : 'Asked for. Go on.' }; }
    // the variants it is about to write, all at once (the page canvas sets a frame for each)
    if (kind === 'plans') { const pl = planOf(args, { findings: (doc.findings || []).map((id) => ({ id, says: doc.says?.[id] || '' })), n: doc.n || null }); if (pl.error) return { text: pl.error };
      // (variants that would read as one page are planned again, once; asked for as they are, they are taken the second time. Those made to
      // show looks of a block the creator chose are one page with each of them: that is what was asked)
      const one = doc.output === 'changed-page' || t.variants?.planAsked || t.entries.some((e) => e.given) ? '' : sameSkeleton(args, { total: had.total || 0 });
      if (one) { t.variants = { ...t.variants, planAsked: true }; await saveThreads(ctx, doc.pageId, threads); return { text: `Not shown yet: ${one}. Seen small beside each other they would look like one page. Give each its own opening, order and form for its intent, then call plan again with all of them (as they are, if the creator asked for exactly this).` }; }
      // (who a variant is for is the request's to say, designer.mjs whoOf: for everyone, no group; a group the request names, that group)
      const { items } = pl; if (doc.forAll) for (const v of items) v.for = ''; else if (doc.for) for (const v of items) v.for = doc.for;
      const e = { id: mkId('e'), author: 'stardust', text: words(`${items.length} variant${items.length === 1 ? '' : 's'}: ${items.map((v) => `${v.title || v.slug}${v.intent ? ` (${v.intent})` : ''}`).join('; ')}`, 90), at: now(), plans: { items, callId, ...guessed(args) } };
      t.entries.push(e); await saveThreads(ctx, doc.pageId, threads); wrote(doc, e, t);
      return { text: `Shown to the creator, a node set for each.${pl.said.length ? ` Check: ${pl.said.join('. ')}. Call plan again to fix it, or go on.` : ''} Now find their content, make their looks and blocks (plan_look, then make_look or make_block), then write them, in that order.` }; }
    // what it is about to make, said at once: its name, what it changes, its colours (each with its value from the tokens), the rule it bends
    if (kind === 'plan') { const p = await pack(doc); const toks = new Map((p?.tokens || []).flatMap((tk) => [[tk.css, tk.value], [tk.path, tk.value], [String(tk.css || '').replace(/^--/, ''), tk.value]]));
      const resolve = (v, n = 0) => { const x = String(v || '').trim(); const ref = /^var\((--[a-z0-9-]+)\)$/i.exec(x)?.[1]; if (ref && n < 5) return resolve(toks.get(ref), n + 1); return x; };
      const swatches = String(args.colors || '').split(/[,;]+/).map((c) => c.trim()).filter(Boolean).slice(0, 8).map((c) => { const key = c.startsWith('--') || /^[a-z]/i.test(c) && !/^(#|rgb|hsl|oklch|color-mix)/i.test(c) ? c : null; const v = key ? resolve(toks.get(key) ?? toks.get(`--${key.replace(/^--/, '')}`)) : c;
        return { name: c.replace(/^--(color-)?/, ''), value: /^(#[0-9a-f]{3,8}|rgba?\(|hsla?\(|oklch\(|color-mix\()/i.test(v || '') ? v : null }; }).filter((x) => x.value);
      const name = String(args.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
      const e = { id: mkId('e'), author: 'stardust', text: words(`${clip(args.title, 60) || name}: ${clip(args.what, 300)}`, 40), at: now(), plan: { name, title: clip(args.title, 60), what: clip(args.what, 300), swatches, ...(args.block ? { block: clip(args.block, 60) } : {}), ...(args.bends ? { bends: clip(args.bends, 300) } : {}), ...guessed(args), ...blockPlan(args, doc), callId } };
      t.entries.push(e); await saveThreads(ctx, doc.pageId, threads); wrote(doc, e, t); return { text: 'Shown to the designer; a frame is set for it. Now make it.' }; }
    // a look of a block made in Stardust: added to that block (its CSS after the block's, marked with the look's name so a later layer takes its
    // place; the look declared in the block's contract), the rest of the block as it is: the model writes only the look
    // a direction of the block (FEEDBACK F40): the block itself rewritten, made as a block of a name of its own while it is a draft (block.mjs:
    // directionArgs), connected to the node it was asked from; spun off, a new block under the name the person gave it
    let asDirection = null; if (kind === 'direction') { const cur = doc.newBlock ? (t.entries.filter((e) => e.proposal?.block && !e.proposal.replacedBy && !e.proposal.block.direction).at(-1)?.proposal.block || doc.made || null) : null; const seen = doc.newBlock ? cur?.name : doc.block;
      if (!seen) return { text: 'There is no block here yet to make a direction of: make it first with make_block.' };
      if (String(args.spin_off || '').trim()) { asDirection = { spun: seen }; kind = 'block'; args = { ...args, name: String(args.spin_off).trim() }; }
      else { const d = directionArgs(args, { seen, of: cur?.direction?.of || doc.made?.direction?.of || seen }); if (d.error) return { text: `${d.error} Nothing was made.` }; asDirection = { of: d.of, slug: d.slug, title: clip(args.title, 60).trim() }; kind = 'block'; args = d.args; } }
    // (the block a look is added to: the canvas's own, by its name; in a thread that also made directions of it, never the last of those)
    let asLook = null; if (kind === 'look' && doc.newBlock) { const live = t.entries.filter((e) => e.proposal?.block && !e.proposal.replacedBy);
      const cur = (doc.made?.name ? live.filter((e) => e.proposal.block.name === doc.made.name).at(-1)?.proposal : null) || (doc.made ? { block: doc.made, ops: [{ op: 'style', css: doc.made.css || '' }] } : null) || live.filter((e) => !e.proposal.block.direction && !e.proposal.block.spun).at(-1)?.proposal;
      if (!cur) return { text: 'There is no block here yet: make it first with make_block.' }; const b = cur.block; const cls = String(args.class || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
      if (!/^[a-z]/.test(cls) || cls === b.name || cls === 'default') return { text: `The look needs a class of its own: lowercase words joined by hyphens, not ${b.name} or default.` };
      const esc = (x) => x.replace(/[-.]/g, (m) => `\\${m}`); const base = (cur.ops || []).filter((o) => o.op === 'style').map((o) => o.css).join('\n').replace(new RegExp(`\\n?/\\* look: ${esc(cls)} \\*/[\\s\\S]*?(?=\\n?/\\* look: |$)`), '');
      const c = typeof b.contract === 'object' && b.contract ? b.contract : {}; const was = (c.looks || []).find((l) => (l.class || l.name) === cls); const lf = ((was ? was.from : doc.lookFrom) || []).filter((x) => typeof x === 'string' && x !== cls && x !== b.name);
      const looks = [...(c.looks || []).filter((l) => (l.class || l.name) !== cls), { name: cls, class: cls, ...(args.note ? { description: clip(args.note, 300) } : {}), ...(lf?.length ? { from: lf } : {}) }];
      asLook = { class: cls, note: clip(args.note, 240), css: String(args.css || '') }; kind = 'block'; args = { name: b.name, title: b.title, note: b.note, css: `${base.trimEnd()}\n/* look: ${cls} */\n${String(args.css || '')}`, js: b.js, contract: JSON.stringify({ ...c, looks }), sample: b.sample }; }
    const note = clip(args.note, 240); const css = String(args.css || ''); let reach = null, ops, same = [], made = null, more = [], elsewhere = null, site = null;
    // a new block: one per thread, every call after the first a revision of it (block.mjs checks it; its CSS is a change at the block's reach)
    // the whole new page (use case 1): its document, checked in code (newpage.mjs); called again it takes the place of the one before
    if (kind === 'newpage') { const p = await pack(doc); const madeHere = t.entries.filter((e) => e.proposal?.block && !e.proposal.replacedBy).map((e) => e.proposal.block.name);
      const known = new Set([...(doc.blocks || []), ...(doc.made || []).map((m) => m.name), ...Object.keys(p?.components || {}), ...madeHere]);
      // its links: where the creator's material links (other sites, phone numbers, emails, as given) and where the site does; a link in
      // neither is refused, and "#" where the material gives the words a target (newpage-checks.mjs)
      const siteOk = siteLinks(doc.url, { content: had.record?.content || [] }); const material = withMaterial(doc.material || { text: '', links: [], cut: [] }, doc.brought); // (and what a later request for the page brought)
      const lk = checkLinks(args.html, { material, siteOk, base: doc.url }); if (lk.error) return { text: `${lk.error} Nothing was written.` };
      const d = pageDocOf(args, { known, images: doc.images || [], site: doc.url, usage: had.usage, declared: declaredLooks(p), meta: doc.look || {} }); if (d.error) return { text: `${d.error} Nothing was written.` };
      // what the material says and the page does not: sent back once (the page is written either way; a second make_page takes its place),
      // then listed to the creator with the rest of what was left out (links left as plain text, placeholders, images not used)
      const checks = resultsOf({ html: d.html, material, images: doc.images || [], used: d.images, base: doc.url, rules: rulesOf(args.rules), notes: notesOf(args.notes) }); checks.lines = resultLines(checks);
      // the blocks it uses that another draft made and the site's code does not have yet: the creator is told, a save writes their code too
      const earlier = d.blocks.filter((b) => !madeHere.includes(b) && (doc.made || []).some((m) => m.name === b)); if (earlier.length) { checks.earlier = earlier; checks.lines.unshift(earlierLine(earlier.map((b) => ({ name: b, title: (doc.made || []).find((m) => m.name === b)?.title || '' })))); }
      const cov = materialCoverage(material.text, d.html, notesOf(args.notes)); const ask = cov.total > 0 && cov.share < COVERAGE_ASK && !t.newPage?.coverageAsked; if (ask) t.newPage = { ...t.newPage, coverageAsked: true };
      const e = { id: mkId('e'), author: 'stardust', text: words(note || `The page ${d.title}.`, 40), at: now(), newPage: { path: doc.path, title: d.title, description: d.description, html: d.html, blocks: d.blocks.filter((b) => madeHere.includes(b)), ...(earlier.length ? { earlier } : {}), images: (doc.images || []).filter((im) => d.images.includes(im.n)), checks, ...(doc.look && Object.keys(doc.look).length ? { look: doc.look } : {}), callId }, node: nodeId(`page:${String(doc.path || '').toLowerCase()}`), from: lineage(null, { page: doc.url }) };
      for (const x of t.entries) if (x.newPage && !x.newPage.replacedBy) x.newPage.replacedBy = e.id;
      t.entries.push(e); await saveThreads(ctx, doc.pageId, threads); wrote(doc, e, t);
      return { text: `The page for ${doc.path} is ready: ${d.sections} section${d.sections === 1 ? '' : 's'}, blocks: ${d.blocks.join(', ') || 'none'}.${d.left.length ? ` Check: ${d.left.join('; ')}.` : ''}${ask ? ` But ${coverageAsk(cov)}` : cov.missing.length ? ` ${cov.missing.length} part${cov.missing.length === 1 ? '' : 's'} of the creator's material ${cov.missing.length === 1 ? 'is' : 'are'} still not on it: the creator is shown which. Do not list them in your answer.` : ''}${checks.links.plain.length ? ` ${checks.links.plain.length} of the material's ${checks.links.given} links are not links on the page: the creator is shown which.` : ''}${earlier.length ? ` It uses ${earlier.join(', ')}, made in another draft and not in the site's code yet: the creator is told, and saving the page writes ${earlier.length === 1 ? 'its' : 'their'} code too.` : ''}` }; }
    // one variant of a page (use case 5): a whole page of its own among the site's drafts (/drafts/stardust/<page path>/variants/<set>/), never
    // indexed, pointing at the page; the same slug replaces it
    if (kind === 'variant') { const p = await pack(doc); const madeHere = t.entries.filter((e) => e.proposal?.block && !e.proposal.replacedBy).map((e) => e.proposal.block.name);
      const slug = String(args.slug || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); if (!/^[a-z]/.test(slug)) return { text: 'The variant needs a slug: lowercase words joined by hyphens.' };
      const known = new Set([...(doc.blocks || []), ...(doc.made || []).map((m) => m.name), ...Object.keys(p?.components || {}), ...madeHere]); const path = `${doc.variantsBase}/${slug}`;
      // made from the page itself (variant.mjs): its sections, others copied whole, words and items replaced; then checked as any page is
      const original = had.own; if (!original?.length) return { text: 'The page\'s own sections could not be read: nothing was written.' };
      // (its words are read by a person: no finding's id in them)
      { const said = Object.entries(doc.says || {}).map(([id, says]) => ({ id, says })); args = { ...args, ...Object.fromEntries(['title', 'description', 'intent', 'signals', 'bends'].filter((k) => typeof args[k] === 'string').map((k) => [k, args[k].split('\n').map((l) => withoutIds(l, said)).join('\n')])) }; }
      const looks = runLooks(t.entries).map(({ block, class: cls }) => ({ block, class: cls }));
      const linkOk = siteLinks(doc.url, { original, content: had.record?.content || [] });
      const plan = await composeVariant(args.sections, { original, read: async (pth) => had.pages.get(pth) || null, made: madeHere, looks, linkOk }); if (plan.error) return { text: `${plan.error} Nothing was written.` };
      const d = pageDocOf({ ...args, html: plan.html }, { known, site: doc.url, usage: had.usage, fresh: looks, declared: declaredLooks(p), meta: { ...(doc.pageMeta || {}), Robots: 'noindex, nofollow', Canonical: doc.url.split(/[?#]/)[0] } }); if (d.error) return { text: `${d.error} Nothing was written.` };
      // its plan (the plan tool): the intent it answers, the findings it cites, its changes by kind
      // (a changed page has one draft: its plan's one item, whatever slug the variant was written under)
      const items = t.entries.filter((x) => x.plans).at(-1)?.plans.items || []; const planned = items.find((x) => x.slug === slug) || (doc.output === 'changed-page' && items.length === 1 ? items[0] : null);
      const v = { setId: doc.setId, path, slug, title: d.title, description: d.description, intent: clip(args.intent, 600), audience: doc.forAll ? '' : clip(doc.for || args.audience, 160), signals: clip(args.signals, 1500), bends: clip(args.bends, 600), html: d.html, plan: clip(String(args.sections || ''), 60000), blocks: d.blocks.filter((b) => madeHere.includes(b)), looks: plan.looked, from: plan.from, changed: plan.changed, ...(plan.cut.length ? { leftOut: plan.cut.map((n) => sectionName(original[n], n)) } : {}), drawn: drawnOf(d.html), callId,
        // its name: a changed page's is the request's own words (designer.mjs requestName, kept with the run); a variant's is its plan's
        ...(planned ? { ...(planned.title ? { name: planned.title } : {}), answers: planned.intent, cites: planned.cites, changes: planned.changes, ...(planned.goal ? { goal: planned.goal } : {}) } : {}), ...(doc.output === 'changed-page' && doc.name ? { name: (doc.titled && titleOf(planned?.title, doc.titled.says, doc.titled)) || doc.name } : {}) };
      for (const x of t.entries) if (x.variant?.slug === slug && !x.variant.replacedBy) x.variant.replacedBy = callId;
      const e = { id: mkId('e'), author: 'stardust', text: words(`${d.title}: ${args.intent || ''}`, 40), at: now(), variant: v, node: `variant:${path}`, from: nodeId(doc.from) || lineage(null, { page: doc.url }) }; t.entries.push(e); await saveThreads(ctx, doc.pageId, threads); wrote(doc, e, t);
      const made = [...plan.looked.map((x) => `the look ${x.class} on ${x.block} (section ${x.section})`), ...v.blocks.map((b) => `the new block ${b}`)];
      // what its plan said it would make and it does not show (a look or a new block)
      const missing = (planned?.changes || []).filter((c) => (c.kind === 'block' && c.name && !v.blocks.includes(c.name)) || ((c.kind === 'design' || c.kind === 'behaviour') && c.name && c.block && !plan.looked.some((x) => x.class === c.name && x.block === c.block))).map((c) => (c.kind === 'block' ? `the new block ${c.name}` : `the look ${c.name} on ${c.block}`));
      return { text: `Variant "${slug}" written for ${path}: ${d.sections} sections (the page's ${plan.kept.join(', ') || 'none'}${plan.copied.length ? `; copied: ${plan.copied.join(', ')}` : ''}${plan.cut.length ? `; cut: ${plan.cut.join(', ')}` : ''}), ${plan.unlinked.length ? `its menu without ${plan.unlinked.map((x) => `"${x}"`).join(', ')} (the parts they went to are cut), ` : ''}blocks: ${d.blocks.join(', ') || 'none'}.${made.length ? ` Made in this run and shown in it: ${made.join('; ')}.` : ''}${planned ? '' : ' It is not in the plan: call plan with it first, or write it with a planned slug.'}${missing.length ? ` Its plan has ${missing.join(', ')}, which it does not show: put ${missing.length === 1 ? 'it' : 'them'} in its sections, or say why not.` : ''}${d.left.length ? ` Check: ${d.left.join('; ')}.` : ''}` }; }
    // (what a new version takes the place of: on a block's canvas, the block made there before, under whatever name; a direction or a
    // spun-off block only an earlier version of itself, and a revision of the canvas's block leaves the directions made from it as they are)
    // (one of two ways of a new block: never the other's name)
    if (kind === 'block' && !asLook && !asDirection && doc.twin) args = apart(args, threads.filter((x) => x.id !== t.id && x.twin?.set === doc.twin.set).flatMap((x) => x.entries.filter((e) => e.proposal?.block && !e.proposal.replacedBy).map((e) => e.proposal.block.name)));
    if (kind === 'block') { const live = t.entries.filter((e) => e.proposal?.block && !e.proposal.replacedBy); const named = live.filter((e) => e.proposal.block.name === args.name);
      const mine = asDirection || ['newpage', 'variants'].includes(doc.kind) || named.some((e) => e.proposal.block.direction || e.proposal.block.spun) ? named : live.filter((e) => !e.proposal.block.direction && !e.proposal.block.spun); const p = await pack(doc);
      // a new page's new block says which of the site's blocks were looked at and why none fits (newpage.mjs): kept in its note, for the creator
      if (doc.kind === 'newpage' && !asLook) { const c = consideredOf(args.considered, doc.blocks || []); if (c.error) return { text: `${c.error} Nothing was made.` }; args = { ...args, note: c.note(args.note) }; }
      site = had.css;
      // A block made in Stardust is known by its name everywhere (its board, the pages that use it): another run never makes one under a name
      // that is taken, it would stand in the place of the first
      if (!asLook && !asDirection?.of && !mine.length) { const name = String(args.name || ''); const taken = name !== doc.made?.name && (await siteChanges(ctx, doc.url).catch(() => [])).find((c) => c.block?.name === name && c.shown !== false && c.threadId !== t.id);
        if (taken) return { text: `"${name}" is a block made in Stardust before, and it stays as it is. ${doc.kind === 'newpage' ? 'Put it on the page with the content it was made with (read_block_examples gives it); where the part needs something else, make a new block under another name' : 'Give this one another name, for what makes it different'}. Nothing was made.` }; }
      const b = madeBlock(args, { site, defined: site || p ? definedOf(site, p) : null, only: asLook ? asLook.css : null, taken: [...(doc.blocks || []), ...Object.keys(p?.components || {})], same: mine.at(-1)?.proposal.block.name || doc.made?.name || null, prev: (({ proposal: pp } = {}) => (pp ? { ...pp.block, css: (pp.ops || []).filter((o) => o.op === 'style').map((o) => o.css).join('\n') } : null))(mine.at(-1)) }); if (b.error) return { text: b.error };
      made = b.block; if (doc.for) made.for = doc.for; more = b.findings; same = mine; if (asDirection?.of) made.direction = { of: asDirection.of, slug: asDirection.slug, ...(asDirection.title ? { title: asDirection.title } : {}) }; else if (asDirection?.spun) made.spun = { from: asDirection.spun };
      // (revised, or given a look: it is still the direction, or the spun-off block, it was)
      else { const was = [mine.at(-1)?.proposal.block, doc.made].find((x) => x?.name === made.name); if (was?.direction) made.direction = was.direction; if (was?.spun) made.spun = was.spun; const twin = was?.twin || doc.twin; if (twin && !made.direction && !made.spun) made.twin = twin; } reach = { level: 'block', block: made.name }; ops = [{ op: 'style', css: made.css }];
      if (!asDirection && doc.made?.id && !mine.some((x) => x.proposal.id === doc.made.id)) elsewhere = doc.made.id; } // made in another thread: off in the site's list
    // one of the site's blocks placed by the selection, in a section of its own (a document-level change: the save puts it in the document)
    else if (kind === 'place') { const name = String(args.block || ''); const p = await pack(doc); const known = new Set([...(doc.blocks || []), ...(doc.made || []).map((m) => m.name), ...Object.keys(p?.components || {})]);
      if (!BLOCK_NAME.test(name) || !known.has(name)) return { text: `"${clip(name, 40)}" is not one of the site's blocks (${[...known].slice(0, 30).join(', ') || 'none known'}): nothing was placed. When none fits, use new_block.` };
      const sm = sampleOf(args.html, name); if (sm.error) return { text: `${sm.error} Nothing was placed.` }; if (!doc.target?.selector) return { text: 'There is no selection to place it by: nothing was placed.' };
      { const cls = (/^<div class="([^"]+)"/.exec(sm.html)?.[1] || '').split(/\s+/); const why = offPattern(had.usage, name, cls.slice(1), { declared: declaredLooks(p)[name] }); if (why) return { text: `${why} Nothing was placed.` }; }
      reach = null; ops = [{ op: 'block', target: doc.target.selector, position: args.where === 'before' ? 'beforebegin' : 'afterend', block: name, html: sm.html }];
      if (args.title) { const tt = clip(String(args.title).replace(/[✦.]+$/g, '').trim(), 60); if (tt) t.title = tt; } }
    // none fits: the request goes to a new block's canvas (the card links to it), which says when the block is made
    else if (kind === 'handoff') { const request = clip(args.request, 800).trim(); if (!request) return { text: 'Say what the new block is for: nothing was handed over.' };
      const e = { id: mkId('e'), author: 'stardust', text: words(note || 'This needs a new block: make it on its canvas.', 40), at: now(), handoff: { request, callId } };
      t.entries.push(e); await saveThreads(ctx, doc.pageId, threads); wrote(doc, e, t);
      return { text: "Handed over: the creator has a link to the new block's canvas, with the request; the block is placed here once made. Say so in one sentence." }; }
    else if (kind === 'look' && doc.kind === 'variants') { // a signature moment of a variant: a new look of the site's block named, only where a variant puts it
      const block = String(args.block || '').trim().toLowerCase(); const p = await pack(doc); const madeHere = t.entries.filter((e) => e.proposal?.block && !e.proposal.replacedBy).map((e) => e.proposal.block.name);
      if (madeHere.includes(block)) return { text: `${block} was made in this run: make it as the variant needs it (make_block again), not a look of it. Nothing was made.` };
      const known = new Set([...(doc.blocks || []), ...Object.keys(p?.components || {})]); const usage = had.usage;
      if (!BLOCK_NAME.test(block) || !(known.has(block) || usage?.[block])) return { text: `"${clip(block, 40)}" is not one of the site's blocks (${[...known].slice(0, 30).join(', ') || 'none known'}): a look is of one of them. Nothing was made.` };
      if (Array.isArray(doc.rendered) && !doc.rendered.some((r) => r.block === block)) return { text: `There is no drawn markup of the ${block} block on this page (read_block has none of it): a look written without it breaks. Make this moment on a block read_block shows (${doc.rendered.map((r) => r.block).join(', ') || 'none'}), or as a new block. Nothing was made.` };
      const mine = t.entries.filter((e) => e.proposal?.reach?.look?.class && !e.proposal.replacedBy);
      same = mine.filter((e) => e.proposal.reach.block === block && e.proposal.reach.look.class === args.class);
      const has = Object.keys(usage?.[block]?.combos || {}).flatMap((c) => c.split(' ')).filter(Boolean);
      const taken = [...has, ...(p?.components?.[block]?.looks || []).map((l) => l?.class || l?.name).filter((c) => typeof c === 'string'), ...mine.filter((e) => !same.includes(e)).map((e) => e.proposal.reach.look.class)];
      { const narrow = narrowMedia(css); if (narrow) return { text: `The look's own @media (max-width: ${narrow}px) leaves out most phones (they are 360 to 430px wide, and more): for a look on phones give device "phone" (the server scopes it to the site's own breakpoint) and write its CSS without a media query of its own. Nothing was made.` }; }
      const device = /^(phone|mobile)$/i.test(args.device || '') ? 'phone' : /^desktop$/i.test(args.device || '') ? 'desktop' : null;
      // a request for every visitor is not narrowed to one device by what the findings say of a group (who a request is for: designer.mjs whoOf)
      if (device && doc.forAll && !doc.oneDevice) return { text: `This request is for every visitor of the page, on any device: it names no group and no device. Make the look for every device (leave device out): what the findings say of ${device === 'phone' ? 'phones' : 'desktops'} is evidence for the change, not who it is for. Nothing was made.` };
      const nl = newLook({ level: 'new', block, classes: [] }, { ops: [{ op: 'style', css: deviceCss(css, device, doc.rendered?.find?.((x) => x.block === block)?.css) }] }, { class: args.class, note }, note, taken); if (nl.error) return { text: nl.error };
      reach = nl.look.reach; ops = scopeOps(nl.ops, reach); if (device) reach.look.device = device;
      more = [unmatched(css, doc.rendered, block, nl.look.class), positional(css), ...roleFindings(css, { shapes: p ? shapesOf(p) : null, parts: partRolesOf(p, block) })].filter(Boolean);
      if (args.js) { const esc = (x) => String(x).replace(/[-.]/g, (c) => `\\${c}`); let js = String(args.js);
        if (nl.look.class !== args.class) js = js.replace(new RegExp(`(['"\`.])${esc(args.class)}(?![\\w-])`, 'g'), `$1${nl.look.class}`);
        const why = scriptFindings(js); if (why.length) return { text: `The look's script cannot run: ${why.join('; ')}. Nothing was made.` };
        if (!new RegExp(`(['"\`.])${esc(nl.look.class)}(?![\\w-])`).test(js)) return { text: `The look's script must find its blocks by .${block}.${nl.look.class}. Nothing was made.` };
        ops = [...ops, { op: 'script', js }]; } }
    else if (kind === 'look') { const mine = t.entries.filter((e) => e.proposal?.reach?.look?.class);
      // a revision of a look made in this thread keeps its class; so does one of the look the request is about (its reach), whichever thread made it
      const its = doc.reach?.level === 'variant' && doc.reach.block === doc.block && doc.reach.look?.class === args.class && LOOK.test(args.class);
      same = its ? liveLook(threads, doc.block, args.class) : mine.filter((e) => e.proposal.reach.look.class === args.class && !e.proposal.replacedBy);
      const taken = [...(doc.looks || []), ...mine.map((e) => e.proposal.reach.look.class)].filter((c) => !((same.length || its) && c === args.class));
      const was = its ? doc.reach.look.from || same.at(-1)?.proposal.reach.look.from || [] : null; // (what it is drawn over stays what it was)
      const p = newLook({ level: 'new', block: doc.block, classes: was || doc.own || [] }, { ops: [{ op: 'style', css }] }, { class: args.class, note }, note, taken); if (p.error) return { text: p.error };
      reach = p.look.reach; ops = scopeOps(p.ops, reach);
      // its behaviour: a script that finds its blocks by the look's class (renamed with it), within the rules for generated scripts
      if (args.js) { const esc = (x) => String(x).replace(/[-.]/g, (c) => `\\${c}`); let js = String(args.js);
        if (p.look.class !== args.class) js = js.replace(new RegExp(`(['"\`.])${esc(args.class)}(?![\\w-])`, 'g'), `$1${p.look.class}`);
        const why = scriptFindings(js); if (why.length) return { text: `The look's script cannot run: ${why.join('; ')}. Nothing was made.` };
        if (!new RegExp(`(['"\`.])${esc(p.look.class)}(?![\\w-])`).test(js)) return { text: `The look's script must find its blocks by .${doc.block}.${p.look.class}. Nothing was made.` };
        ops = [...ops, { op: 'script', js }]; } }
    else if (kind === 'page') { let patch = null; try { patch = typeof args.patch === 'string' ? JSON.parse(args.patch) : args.patch; } catch { return { text: 'The patch is not valid JSON: nothing changed.' }; }
      if (!Array.isArray(patch?.ops) || !patch.ops.length) return { text: 'The patch has no ops: nothing changed.' };
      reach = doc.reach || null; ops = scopeOps(patch.ops, reach);
      const why = [...new Set(ops.filter((o) => o?.op === 'script').flatMap((o) => scriptFindings(o.js)))]; if (why.length) return { text: `The patch's script cannot run: ${why.join('; ')}. Nothing changed.` };
      // the earlier changes it takes the place of, by the labels the request gave them (c1, c2…): switched off, pointing at the new one
      const ids = [...new Set(String(args.replaces || '').match(/\bc\d+\b/g) || [])].map((l) => (doc.mine || []).find((m) => m.label === l)?.id).filter(Boolean);
      same = t.entries.filter((e) => e.proposal && ids.includes(e.proposal.id) && !e.proposal.replacedBy);
      if (args.title) { const tt = clip(String(args.title).replace(/[✦.]+$/g, '').replace(/^✦\s*/, '').trim(), 60); if (tt) t.title = tt; } }
    else { reach = doc.reach || null; ops = css.trim() || !args.js ? scopeOps([{ op: 'style', css }], reach) : [];
      // a change to the block's layout that leaves the old layout's sizing on its items (FEEDBACK F46): told, to be reset in the same change
      { const lo = reach?.level === 'block' && css.trim() ? layoutLeftovers(css, doc.css || '', doc.block || reach.block || '') : ''; if (lo) more.push(lo); }
      // a behaviour of the block (the block output: a revision's JS), for every block of the name: checked as a look's script is; it is replayed in
      // the block's own module when its code is saved (site-write.mjs)
      const js = String(args.js || '').trim(); if (js) { if (reach?.level !== 'block') return { text: 'A behaviour is made for every block of the name: choose that reach on the card. Nothing changed.' };
        const why = scriptFindings(js); if (why.length) return { text: `The behaviour cannot run: ${why.join('; ')}. Nothing changed.` };
        if (!new RegExp(`\\.${String(doc.block || '').replace(/[-.]/g, (m) => `\\${m}`)}(?![\\w-])`).test(js)) return { text: `The behaviour must find its blocks by .${doc.block}. Nothing changed.` }; ops = [...ops, { op: 'script', js }]; } }
    if (!ops.every((o) => o.op !== 'style' || cleanCss(o.css))) return { text: 'That CSS cannot be kept (a script, an expression or a binding in it).' };
    // every part of what the model wrote, by its kind (modelOps: markup put in, an attribute set, a script, a style): with one that may not be
    // kept nothing is, and the model is told which, to write the change again without it
    { const no = modelOps(ops).left; if (no.length) return { text: `That change cannot be kept: ${no.slice(0, 4).join('; ')}. Nothing changed.` }; }
    // (a new block on a site whose design system was not read: its literals are tied to the site's own custom properties instead)
    const ck = checkOps(ops, (await pack(doc)) || (made && site ? { tokens: siteTokens(site) } : null), reach);
    if (made) { const { css: _css, ...rest } = made; made = rest; } // its CSS is the change's (checked, tied to tokens): the block keeps the rest
    // (the same block sent again, to the letter: it is there already, nothing is made a second time and no version is added)
    if (made && !asLook) { const last = same.filter((x) => x.proposal?.block?.name === made.name && x.proposal.shown !== false).at(-1)?.proposal; const said = (b, o) => JSON.stringify([b.js || '', b.sample || '', b.contract || null, (o || []).map((x) => x.css || x.js || '')]);
      if (last && said(last.block, last.ops) === said(made, ck.ops)) return { text: `This is the block "${made.name}" as it already is on the canvas: nothing changed, so nothing was made again. Do not send it once more; end with your closing line, or send it only with something changed.` }; }
    const nt = kind === 'page' ? noteOf(clip(args.note, 2000)) : { text: words(kind === 'look' ? `${reach.look.class}: ${note}` : asLook ? `${asLook.class}: ${asLook.note}` : made ? `${made.name}: ${made.note || note}` : note, 45) }; const did = kind === 'page' || kind === 'place' ? didOf(args.did) : '';
    const e = { id: mkId('e'), author: 'stardust', text: nt.text, at: now(), ...(did ? { did } : {}), ...(nt.over ? { over: nt.over } : {}),
      proposal: { id: mkId('p'), ops: ck.ops, note: words(made?.note || note, 30), ...(reach ? { reach } : {}), ...(made ? { block: made } : {}), callId, shown: true }, ...(ck.fixed.length || ck.findings.length ? { checks: { fixed: ck.fixed.slice(0, 20), findings: ck.findings.slice(0, 5) } } : {}) };
    // what the card says of it: what its sample content leaves to fill in (the placeholders in brackets), and how to see a part of it that shows
    // only after a click or on hover (kept through a revision that says nothing of it, "none" takes it away)
    if (doc.kind !== 'newpage' && doc.kind !== 'variants' && (made || kind === 'look')) { const fill = made ? placeholdersIn(made.sample || '').map((x) => clip(x.slice(1, -1).trim(), 80)).filter(Boolean).slice(0, 12) : []; if (fill.length) e.proposal.fill = fill;
      const says = clip(args.opens, 160).trim(); const at = clip(args.opens_at, 160).trim(); const prev = [...same].reverse().find((x) => x.proposal?.opens)?.proposal.opens;
      const opens = says ? (/^none\b/i.test(says) ? null : { says, ...(at && !/[<>{}]/.test(at) ? { at } : {}) }) : prev || null; if (opens) e.proposal.opens = opens; }
    // lineage (elements.mjs): each made element names itself (node) and the element it was made from (from): the node selected on the board
    // when it was asked, else the block of a look, else the page a handed-over block was asked from (a new block made on its own board has none);
    // a block keeps the lineage it was first made with through its revisions, and a look of it its own
    if (made) { const prev = same.filter((x) => x.proposal?.block).at(-1)?.proposal.block || (doc.made?.name === made.name ? doc.made : null); made.from = prev && 'from' in prev ? prev.from : (asLook ? null : nodeId(doc.from)) || (made.for ? lineage(null, { page: doc.url }) : null); if (asDirection && !made.from) made.from = `block:${asDirection.of || asDirection.spun}`; }
    if (asLook) { const node = `look:${made.name}:${asLook.class}`; Object.assign(e, { node, from: keepFrom(threads, node, nodeId(doc.from) || `block:${made.name}`) }); }
    else if (made) Object.assign(e, { node: `block:${made.name}`, from: made.from });
    else if (reach?.look) { const node = `look:${reach.block}:${reach.look.class}`; Object.assign(e, { node, from: keepFrom(threads, node, doc.kind === 'variants' ? lineage(null, { page: doc.url }) : lineage(doc.from, { look: reach })) }); }
    // a block made in another thread of this page: that change is replaced there too (one version of a block is on at a time)
    if (elsewhere) for (const x of threads.flatMap((th) => th.entries)) if (x.proposal?.id === elsewhere && !same.includes(x)) same.push(x);
    // (what the person's own act takes the place of, as the request said it: once, by the first change of the run)
    if (['page', 'place', 'change'].includes(kind)) for (const x of t.entries) if (x.proposal && doc.replaces?.includes(x.proposal.id) && !x.proposal.replacedBy && !same.includes(x)) same.push(x);
    if (same.length) { e.proposal.replaces = same.map((x) => x.proposal.id); for (const x of same) { x.proposal.replacedBy = e.proposal.id; x.proposal.shown = false; } }
    t.entries.push(e); await saveThreads(ctx, doc.pageId, threads); wrote(doc, e, t);
    // (a variants run's looks and blocks are its set's: drawn in its frames and on its own pages from the set, never in the site's list, where
    // they would show on every page of the space and a later run's look of the same name would fight them)
    if (reach && /^(block|variant|style)$/.test(reach.level) && doc.kind !== 'variants') { const off = new Set([...same.map((x) => x.proposal.id), ...(elsewhere ? [elsewhere] : [])]);
      await siteEdit(ctx, doc.url, (l) => [...l.map((c) => (off.has(c.proposalId) ? { ...c, shown: false } : c)), { proposalId: e.proposal.id, threadId: t.id, page: doc.pageId, pageUrl: clip(doc.url, 400), ...siteReach(reach), ops: e.proposal.ops, ...(made ? { block: made } : {}), ...(made ? { node: `block:${made.name}`, from: made.from } : e.node ? { node: e.node, from: e.from } : {}), note: e.proposal.note, shown: true, at: now() }]); }
    if (asLook) return { text: `Look "${asLook.class}" ${same.some((x) => (x.proposal.block?.contract?.looks || []).some((l) => (l.class || l.name) === asLook.class)) ? 'revised' : 'added'} to ${made.name}, drawn beside its other looks.${ck.findings.length ? ` Check: ${ck.findings.join('; ')}.` : ''}` };
    if (made) return { text: `Block "${made.name}" ${same.length ? 'revised' : 'made'} and drawn on the canvas.${ck.fixed.length ? ` ${ck.fixed.length} value${ck.fixed.length === 1 ? '' : 's'} tied to the design system's tokens.` : ''}${ck.findings.length ? ` Check: ${ck.findings.join('; ')}.` : ''}${more.length ? ` For its contract only, and no reason to send the block again (the next version may put it right): ${more.join('; ')}.` : ''}` };
    const what = kind === 'look' ? `Look "${reach.look.class}" ${same.length ? 'revised' : 'made'}, scoped to .${reach.block}.${reach.look.class}${doc.kind === 'variants' ? `: put it on the ${reach.block} of a variant's section with "look": {"block": "${reach.block}", "class": "${reach.look.class}"}` : ''}` : `Change made${same.length ? `, taking the place of ${same.length} earlier change${same.length === 1 ? '' : 's'}` : ''}`;
    return { text: `${what}.${ck.fixed.length ? ` ${ck.fixed.length} value${ck.fixed.length === 1 ? '' : 's'} tied to the design system's tokens.` : ''}${[...ck.findings, ...(made ? [] : more)].length ? ` Check: ${[...ck.findings, ...(made ? [] : more)].join('; ')}.` : ''}` }; };
  // the engine it serves (createEngine attaches itself), and a run it started: kept in the host's list of open runs, settled when it ends
  let engine = null;
  const started = async (doc, ids) => { const ctx = ctxOf(doc); const run = { pageId: doc.pageId, threadId: doc.threadId, space: doc.space || '', kind: doc.kind || 'canvas', ...(doc.usage ? { usage: doc.usage } : {}), at: Date.now(), ...ids };
    await locked('engine:runs', async () => { const open = (await runs.get('engine:runs')) || []; await runs.put('engine:runs', [...open.filter((r) => r.sub !== ids.sub), run]); });
    return engineSettle(ctx, engine, run, (entry, thread) => wrote(run, entry, thread, run.sub)); };
  // what the site serves (C2): an index as its columns and first rows, or a page's authored content; on the page's own origin only
  const site = async (doc, path) => { let origin; try { origin = new URL(doc.url).origin; } catch { return 'The page has no address to read the site from.'; }
    const p = String(path || ''); if (!/^\/(?!\/)[^\s]*$/.test(p) || /[<>"']/.test(p)) return 'A path on the site, starting with /.';
    // (a test server only, SL_TEST_HIDE=1: the paths kept in its store under test:hidden are answered as not there, so a measurement can
    // keep a page out of a run's reach: a page rebuilt from its own text must not be read back from the site)
    if (env?.SL_TEST_HIDE === '1') { const hid = await store.get('test:hidden').catch(() => null); const key = (x) => String(x || '').replace(/\.(plain\.)?html$/, '').replace(/\/index$/, '/').replace(/(.)\/$/, '$1'); if (Array.isArray(hid) && hid.map(key).includes(key(p))) return `Nothing at ${p} (HTTP 404).`; }
    const json = /\.json(\?|$)/.test(p); const u = new URL(json ? p : `${p === '/' ? '/index' : p.replace(/\/$/, '').replace(/\.html$/, '')}.plain.html`, origin); if (u.origin !== origin) return 'Only the site\'s own paths.';
    if (json && !u.searchParams.has('limit')) u.searchParams.set('limit', '500');
    let r; try { r = await fetchFor(doc)(u.href, { signal: AbortSignal.timeout(8000) }); } catch (e) { return `Nothing read at ${p}: ${clip(e?.message || e, 120)}.`; } if (!r?.ok) return `Nothing at ${p} (HTTP ${r?.status}).`;
    if (!json) return `The content of ${p} as authored:\n${clip(await r.text(), 8000)}`;
    let j; try { j = await r.json(); } catch { return `${p} is not JSON.`; } const sheets = j[':names'] ? j[':names'].map((n) => [n, j[n]]) : [['data', j]];
    return sheets.map(([n, sh]) => { const rows = Array.isArray(sh?.data) ? sh.data : []; const cols = sh?.columns || Object.keys(rows[0] || {});
      return `${sheets.length > 1 ? `Sheet "${n}": ` : ''}${sh?.total ?? rows.length} rows; columns: ${cols.join(', ')}.\nFirst rows:\n${rows.slice(0, 12).map((x) => JSON.stringify(Object.fromEntries(Object.entries(x).map(([k, v]) => [k, clip(v, 120)])))).join('\n')}`; }).join('\n\n'); };
  const blockSystem = async (doc, block) => blockSystemText(await pack(doc), block);
  // the agent's recall (records.mjs recallText): the person's records on the site the run is for (doc.memory: whose, set by the request)
  const recall = async (doc, a = {}) => { const m = doc?.memory; if (!m || (!m.site && !m.page)) return 'Nothing is remembered here.';
    try { const mem = memoryWith({ db, store: storeOf(doc), person: m.person || '', space: m.space || '' }); const pages = m.site ? (await mem.sitePages(m.site).catch(() => [])).map((p) => p.pid) : [];
      const shared = m.key ? (await mem.sharedRecords(m.key).catch(() => [])).map(sharedView).filter(Boolean) : []; // (the site's: others' with access)
      return recallText([...(await mem.records({ site: m.site, pages: [...new Set([...pages, m.page].filter(Boolean))] })), ...shared], { about: clip(a.about, 200), page: clip(a.page, 300), block: clip(a.block, 60) }).text;
    } catch (e) { console.error('[recall]', e?.message || e); return 'The memory could not be read just now.'; } };
  return { pack, made, site, siteText, examples, content, sections, contractText, designFor, blockSystem, recall, attach: (e) => { engine = e; }, started, progress, relayAnswer };
}
// A run looked at while it goes on, where the engine lives: every so often (SL_RUN_CHECK_S), what its model calls have cost so far and how
// long it has gone on. What its request holds against the caps is raised to that cost (model-usage.mjs runOver), so the caps count the run
// before it settles. Over what a run may cost or last, once the day has reached its cap for everyone, or when it has cost more than it held
// and the day has no room for the rest, the run is stopped as a stop by the person stops it (engine.stop: what it made so far is kept); why
// says so in its closing entry. A run is never stopped for its person's week or day: they are refused before a run starts, never halfway.
// Nothing is looked at where the engine cannot stop a run.
const holdOf = (usage, conv, sub) => usage?.reserved || `run_${conv}_${sub}`; // (what a run holds: its request's, or one of its own)
function runWatch(ctx, engine, { conv, sub, at = 0, usage = null }) { const l = limitsOf(ctx.env); const t0 = at || Date.now(); const w = { why: null, end: () => {} };
  if (typeof engine?.stop !== 'function' || !l.runCheck || !(l.runMax || l.runFor || l.dayCap || usage?.caps?.week || usage?.caps?.own)) return w; let busy = false;
  const look = async () => { if (busy || w.why) return; busy = true;
    try { const now = Date.now(); let why = null; const cost = typeof engine.usage === 'function' ? runCostOf(ctx.env, await engine.usage(conv)) : 0;
      if (l.runFor && now - t0 > l.runFor) why = `this run went on for ${Math.max(1, Math.round(l.runFor / 60e3))} minute${l.runFor < 90e3 ? '' : 's'}, the longest one run may`;
      else if (l.runMax && cost > l.runMax) why = 'this run has used as much of the model as one run may';
      else why = await runOver({ db: ctx.db || null, store: ctx.store, env: ctx.env }, usage, cost, { id: holdOf(usage, conv, sub), now });
      if (why) { w.why = `Stopped here: ${why}. What it made so far is kept.`; await engine.stop(conv); } }
    catch (e) { console.error('[usage] watch', e?.message || e); } finally { busy = false; } };
  const timer = setInterval(look, l.runCheck); timer.unref?.(); w.end = () => clearInterval(timer); return w; }
// A run settled: its answer becomes the thread's closing entry and the thread is no longer working. Called when the run settles, and for
// every run left open when the host starts again (the run itself goes on in the engine). Idempotent.
export async function engineSettle(ctx, engine, { pageId, threadId, conv, sub, kind = 'canvas', usage = null, at = 0 }, onSettled = null) {
  // the wait is outside the thread's lock: the run's tools write under it while it goes on. Meanwhile the run is looked at every so often
  // (runWatch): over what a run may cost or last, or once the day has reached its cap, it is stopped, and its closing entry says why
  const watch = runWatch(ctx, engine, { conv, sub, at, usage }); let s; try { s = await engine.wait(sub); } finally { watch.end(); } if (!s) return null;
  // the run's model calls, kept as the use of the person who asked (model-usage.mjs), here where the engine lives: whether or not the request
  // that started it is still there. Once per run: while it is still in the list of open runs (a database keeps each call once anyway)
  try { const runs = ctx.runs || ctx.store; if (typeof engine.usage === 'function' && (ctx.db || ((await runs.get('engine:runs')) || []).some((r) => r.sub === sub))) {
    const n = await noteEngineCalls({ db: ctx.db || null, store: ctx.store, env: ctx.env }, usage || { kind: `engine-${kind}` }, await engine.usage(conv), { conv, sub }); if (n) console.log(`[usage] run ${conv}:${sub} · ${n} model calls kept`); }
    await usageStore({ db: ctx.db || null, store: ctx.store }).release(holdOf(usage, conv, sub)); } // (the run's real cost stands now: what its request held is given back)
  catch (e) { console.error('[usage] run', e?.message || e); }
  const said = s.status === 'done' ? await engine.answer(conv, s.answer).catch(() => '') : '';
  const out = await locked(pageTurn(ctx.space, pageId), async () => {
    const threads = await loadThreads(ctx, pageId); const ft = threads.find((x) => x.id === threadId); if (!ft || (ft.engine?.done && ft.engine.sub === sub)) return null;
    // on a page, a request that made a change (or handed over to a new block's canvas) has said what it did in that entry: the closing words would only repeat it (a question,
    // or a run that stopped, still gets its entry); on a canvas the closing answer sums up its looks
    const since = ft.entries.length - 1 - [...ft.entries].reverse().findIndex((x) => x.author === 'designer'); const changed = ft.entries.slice(since + 1).some((x) => x.proposal?.callId || x.handoff?.callId);
    const halt = /abort|cancel/i.test(`${s.reason || ''} ${s.status}`); const made = changed || ft.entries.slice(since + 1).some((x) => x.proposal || x.variant || x.newPage || x.plans);
    // (stopped by the person: said as it is, once; for anything else that ended it the reason goes to the log, it is no word for a person)
    if (s.status !== 'done' && !halt) console.error('[engine] ended', s.status, s.reason || '');
    const e = kind === 'page' && changed && s.status === 'done' ? null : { id: mkId('e'), author: 'stardust', text: closing(withoutIds(said) || (s.status === 'done' ? 'Done.' : watch.why || (halt ? `Stopped. ${made ? 'What was made so far stays.' : 'Nothing was changed.'}` : 'It stopped before it was finished.')), 90), at: now(), ...(halt ? { halt: true } : {}) };
    if (e) ft.entries.push(e); ft.engine = { ...(ft.engine || {}), conv, sub, done: true }; await saveThreads(ctx, pageId, threads); onSettled?.(e, ft); return { entry: e, thread: ft }; });
  const runs = ctx.runs || ctx.store; await locked('engine:runs', async () => { await runs.put('engine:runs', ((await runs.get('engine:runs')) || []).filter((r) => r.sub !== sub)); });
  return out;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// A canvas request on the engine: the thread's conversation goes on with what this request knows; the run's tool calls stream as lines, each
// look or change as soon as its tool writes it into the thread, the closing answer when the run settles (which happens with or without
// anyone listening: engineSettle, kept alive by waitUntil), then the tuners of the last change.
const TOOL_LABEL = { make_direction: 'Making a direction of the block', recall: 'Remembering earlier work', read_block: 'Reading the block', read_contract: "Reading the block's contract", read_design: 'Reading the design system', make_look: 'Making a look', change: 'Making the change', make_block: 'Making the block', read_site: "Reading the site's content", add_block: 'Placing the block', new_block: 'Handing over to a new block\'s canvas', make_page: 'Writing the page', make_variant: 'Writing a variant', plan: 'Planning it', plan_look: 'Planning a look', plan_variants: 'Planning the variants', find_content: 'Finding the site\'s content for it', read_sections: 'Reading another page of the site', read_block_examples: 'Reading how the site writes a block', move: 'Showing it' };
// page replies on the engine (phase 2b): every Stardust reply off a canvas, except those that infuse references or attachments and the
// repair round (still the one call); off with SL_ENGINE=off or SL_ENGINE_PAGE=off
const pageOnEngine = (ctx, { refs, repair, canvas }) => !!ctx.engine && !refs.length && !repair && !canvas && ctx.env?.SL_ENGINE !== 'off' && ctx.env?.SL_ENGINE_PAGE !== 'off';
// A request on the engine, canvas or page: the thread's conversation goes on with what the request knows (doc); the run's tool calls stream
// as lines, each change as soon as its tool writes it into the thread, the closing answer once the engine settles the run, then the
// tuners of the last change.
async function* engineStream(ctx, pid, t, text, { kind, doc: given, input, target, fallback = false }) {
  const doc = { ...given, memory: memoryDoc(ctx, pid, given.url || ''), ...(ctx.usage ? { usage: ctx.usage.tag() } : {}) }; // whose memory the run's recall reads, and whose use of the model the run is
  const asked = [...t.entries].reverse().find((e) => e.author === 'designer');
  let r; try { r = await ctx.engine.start({ kind, convId: t.engine?.conv ?? null, model: modelFor(ctx, 'stardust.reply').model, doc, input, requestId: asked?.id }); }
  catch (e) { console.error('[engine] start', e?.message || e); if (fallback) return 'fallback'; yield { type: 'error', message: clip(e?.message || e, 300) }; return; } // a page falls back to the one call
  ctx.usage?.withRun(); // (what the request holds against the model's caps stays with the run: given back where it settles)
  // the run is kept on the thread under the lock the tools write with (a change written meanwhile is never undone by this write; a run that
  // already settled stays done)
  await locked(pageTurn(ctx.space, pid), async () => { const threads = await loadThreads(ctx, pid); const ft = threads.find((x) => x.id === t.id); if (ft) { const done = ft.engine?.sub === r.subId && ft.engine.done; ft.engine = { conv: r.convId, sub: r.subId, at: now(), ...(done ? { done: true } : {}) }; await saveThreads(ctx, pid, threads); } });
  yield { type: 'engine', engine: { conv: r.convId, sub: r.subId } }; // the card knows from now on that a run goes on, and follows it if this stream breaks
  const queue = []; const calls = new Set(); const poll = async () => { for (const tc of await ctx.engine.tools(r.convId).catch(() => [])) if (!calls.has(tc.callId)) { calls.add(tc.callId); queue.push({ type: 'tool', label: TOOL_LABEL[tc.name] || tc.name }); } };
  // the request follows the thread until the engine marks the run done (it settles it where it runs)
  const seen = new Set(t.entries.map((e) => e.id)); let done = false; let last = null; const t0 = Date.now();
  // what the run wrote: from the engine's feed (where it runs: current), else the thread in KV (a Worker may read it stale for a while)
  const key = { space: ctx.space || '', pageId: pid, threadId: t.id }; let since = 0, n = 0; const relayed = new Set();
  const fresh = async function* () { n += 1; const p = await Promise.resolve(ctx.engine.progress?.(key, since)).catch(() => null);
    if (p) { since = p.seq; if (p.doneSub === r.subId) done = true; for (const { entry } of p.items) if (!seen.has(entry.id)) { seen.add(entry.id); if (entry.proposal) last = entry; yield { type: 'result', entry, thread: p.thread }; }
      // a page of the site the server cannot read, asked of the creator's browser (the overlay fetches it with its login and answers on engine/relay)
      for (const rl of p.relays || []) if (!relayed.has(rl.id)) { relayed.add(rl.id); yield { type: 'relay', id: rl.id, path: rl.path }; } if (n % 6) return; }
    const ft = (await loadThreads(ctx, pid)).find((x) => x.id === t.id); if (ft?.engine?.done && ft.engine.sub === r.subId) done = true;
    for (const e of ft?.entries || []) if (!seen.has(e.id)) { seen.add(e.id); if (e.proposal) last = e; yield { type: 'result', entry: e, thread: ft }; } };
  // what a make tool is writing right now (its CSS so far), for the canvas to draw while it is written; every 80 characters or more
  const drafted = new Map(); const named = new Set(); const draft = async () => { const pc = await Promise.resolve(ctx.engine.partial?.(r.convId)).catch(() => null);
    for (const c of pc || []) { // a variant's plan of sections as it is written, for the page canvas to build the variant on the original as it comes
      if (c.name === 'make_variant' && typeof c.args?.sections === 'string') { const n = c.args.sections.length; if (n - (drafted.get(c.callId) || 0) < 40) continue; drafted.set(c.callId, n);
        queue.push({ type: 'draft', tool: c.name, callId: c.callId, ...(typeof c.args.slug === 'string' ? { slug: c.args.slug } : {}), sections: c.args.sections.slice(0, 60000) }); continue; }
      // a new page's sections as they are written, for the page's board to draw the page as it grows (cleaned as the document will be: what
      // is drawn runs nothing)
      if (c.name === 'make_page' && typeof c.args?.html === 'string') { const n = c.args.html.length; if (n - (drafted.get(c.callId) || 0) < 200) continue; drafted.set(c.callId, n);
        queue.push({ type: 'draft', tool: c.name, callId: c.callId, ...(typeof c.args.title === 'string' ? { title: clip(c.args.title, 140) } : {}), html: cleanMarkup(c.args.html.slice(0, 200000)) }); continue; }
      // (a new page's block is named as soon as its writing has begun: it takes a minute or more)
      if (kind === 'newpage' && c.name === 'make_block' && !named.has(c.callId) && typeof c.args?.title === 'string' && typeof c.args.note === 'string') { named.add(c.callId); queue.push({ type: 'making', tool: c.name, title: clip(c.args.title, 80) }); }
      if (!/^(make_look|make_block)$/.test(c.name) || typeof c.args?.css !== 'string') continue; const n = c.args.css.length; if (n - (drafted.get(c.callId) || 0) < 80) continue; drafted.set(c.callId, n);
      queue.push({ type: 'draft', tool: c.name, callId: c.callId, ...(typeof c.args.class === 'string' ? { class: c.args.class } : {}), ...(typeof c.args.name === 'string' ? { name: c.args.name } : {}), ...(typeof c.args.block === 'string' ? { block: c.args.block } : {}), css: c.args.css.slice(0, 40000) }); } };
  while (!done && Date.now() - t0 < 15 * 60000) { await sleep(500); await Promise.all([poll(), draft()]); while (queue.length) yield queue.shift(); yield* fresh(); }
  while (queue.length) yield queue.shift();
  console.log(`[engine] ${pid} ${t.id} ${kind} settled in ${Math.round((Date.now() - t0) / 1000)} s · ${calls.size} tool calls`);
  if (last && !last.proposal?.block) { const threads = await loadThreads(ctx, pid); let tt = threads.find((x) => x.id === t.id); if (!tt?.entries.some((e) => e.id === last.id)) { const p = await Promise.resolve(ctx.engine.progress?.(key, 0)).catch(() => null); if (p?.thread) { const i = threads.findIndex((x) => x.id === t.id); if (i >= 0) threads[i] = p.thread; tt = p.thread; } } const le = tt?.entries.find((e) => e.id === last.id);
    if (le) { const tn = await tunerStep(ctx, pid, tt, threads, le, { text, target, reach: le.proposal.reach || null }); if (tn) yield tn; } }
}
// the look the person has selected on the board, with its own code: what "this" means in the request
const pickedText = (p, block) => { if (!p || typeof p !== 'object' || !/^[a-z0-9][a-z0-9-]{0,60}$/.test(p.class || '')) return ''; const t = (x, n) => (typeof x === 'string' ? clip(x, n) : '');
  return `Selected on the board: the look "${t(p.name, 80).replace(/[\n"]/g, ' ') || p.class}" (.${block}.${p.class}). "This", "it" and "this one" in the request are this look, never another: a copy, a variant or a change starts from it as it is.${p.note ? ` What it is for: ${t(p.note, 400)}` : ''}${p.css ? `\nIts own CSS, over the block's:\n${t(p.css, 9000)}` : ''}${p.js ? `\nIts own script:\n${t(p.js, 6000)}` : ''}`; };
// a block's canvas on the engine: what the canvas knows (the block as rendered, its CSS, its looks)
function engineReply(ctx, page, body, t, text, o) { const pid = page.id;
  return { stream: (async function* () {
    const ds = await o.dsP; yield designEvent(ds);
    const r0 = o.reach && o.reach.level !== 'new' ? o.reach : null;
    const doc = { threadId: t.id, pageId: pid, url: clip(body.url, 400), space: ctx.space || '', ...relayOf(body), block: o.canvas, html: clip(body.target?.html, 20000), css: clip(body.reach?.blockCss || body.reach?.css, 12000), vars: clip(body.target?.vars, 6000),
      own: o.own, looks: o.looks, reach: r0 ? { level: r0.level, block: r0.block, ...(r0.classes ? { classes: r0.classes } : {}), ...(r0.look ? { look: r0.look } : {}) } : null, ...packOf(ctx, ds), ...(nodeId(body.from) ? { from: body.from } : {}), ...replacesOf(body) };
    const given = [ds.pack ? `The site's design system and this block's contract (already read for you):\n${designFor(ds.pack, { block: o.canvas, task: 'generate' })}` : '', doc.html ? `The ${o.canvas} block as rendered (instance classes: ${(o.own || []).join(' ') || 'default'}; looks it has: ${(o.looks || []).join(', ') || 'none besides the default'}):\n${clip(doc.html, 6000)}\nIts CSS:\n${clip(doc.css, 6000)}` : '', pickedText(body.reach?.picked, o.canvas)].filter(Boolean).join('\n\n');
    const brief = await memoryBrief(ctx, page, body.url, { reach: 'block', blocks: [o.canvas] }); // the block's history across the site, the person's preferences
    // the block output (DESIGNER.md, Outputs: a block, new or changed): the request is an intent at block reach, resting on the block's findings
    // across the site (block/evidence), given in D4's brief (designBrief) with the output it makes; the plan says each change's kind and cites
    const blk = body.output === 'block' ? await blockBrief(ctx, page, body, t, text, o, brief) : null; if (blk) { doc.findings = blk.findings; doc.intent = blk.intent; }
    const on = goOnWords(body.partial); // (an answer that stopped, gone on with)
    const ask = o.reach?.level === 'new' ? `${text}\n\n(The designer chose "New variant" on the card: make new looks.)` : text;
    const input = blk ? `${blk.text}${o.reach?.level === 'new' ? '\n\n(The designer chose "New variant" on the card: make new looks.)' : ''}${given ? `\n\nThe block as it is, the material:\n${given}` : ''}` : `${ask}${given ? `\n\n${given}` : ''}${brief ? `\n\n${brief}` : ''}`;
    const rv = reviewOf(body.review); const part = aboutText(aboutFrom(body.about)); // (the part of the block that was pointed at)
    yield* engineStream(ctx, pid, t, text, { kind: 'canvas', doc: { ...doc, kind: 'canvas' }, input: rv ? reviewInput(input, rv) : `${input}${part ? `\n\n${part}` : ''}${on}`, target: { selector: t.selector, html: doc.html, css: '' } });
  })() };
}
// The block output's brief: the request kept as an intent at block reach (the block, the site), resting on the block's findings across the site
// (kept at block reach by block/evidence/keep), and D4's brief around it: the findings to cite by id, the memory, the output and its reach.
// The thread keeps the intent, so its records say what each change answers
async function blockBrief(ctx, page, body, t, text, o, memory) { const url = clip(body.url, 400); const site = siteOf(url, ctx.profiles); const mem = memoryFor(ctx);
  const findings = site ? await mem.findings(blockAt(site, o.canvas).pid).catch(() => []) : [];
  const it = intentOf({ id: intentId('block', page.id, t.id), says: text, reach: 'block', where: { site: site || undefined, block: o.canvas }, rests: findings.map((f) => f.id), source: 'stated', status: 'chosen' });
  const ok = !it.error && !checkIntent(it, findings).length; if (ok) { await mem.saveIntent(page.id, it, { site }).catch(() => {});
    await onThreads(ctx, page.id, async (all) => { const tt = all.find((x) => x.id === t.id); if (tt) { tt.intent = { id: it.id, says: it.says, reach: 'block', block: o.canvas, rests: findings.map((f) => f.id), own: findings.filter((f) => f.where?.block === o.canvas).length }; await saveThreads(ctx, page.id, all); } });
    await keepRecord(ctx, page, url, { action: 'intent', step: 'chosen', intent: it.id, says: it.says, findings: it.rests, scope: { block: o.canvas }, ref: { thread: t.id }, changes: [] }).catch(() => {}); }
  const db = designBrief({ intent: ok ? { id: it.id, says: text, source: 'stated' } : { says: text, source: 'stated' }, findings, memory,
    output: { what: `a revision of the ${o.canvas} block (its CSS or JS, for every page that uses it) or new looks of it (a look is for authors to apply: no page's document changes), checked on its instances across the site; a plan call for each, with its kind and the findings it cites. Its reach is set: every block of the name. Make the change now; never ask about the reach`, reach: `the ${o.canvas} block, on every page of the site that uses it: no page's content, no other block, no design system` } });
  // (how the block's usage data was read: what the read covered, or why there is none, so the run knows what its evidence is worth)
  const note = site ? blockReadNote(await ctx.store.get(blockAt(site, o.canvas).pages).catch(() => null)) : '';
  return { text: note ? `${db.text}\n\nHow the ${o.canvas} block's usage data was read: ${note}.` : db.text, findings: findings.map((f) => f.id), intent: ok ? it.id : null }; }
// (the same words are given to two runs at once: each is told, so that the person has two ways to choose from and not one way twice)
const TWIN_SAYS = { 1: ' Another run makes the same request at the same time, its own way, and the creator picks one of the two: make the way you find best, in full.',
  2: ' Another run makes the same request at the same time, the way most would, and the creator picks one of the two: make a truly different way that answers every part of the request as well. Different in what leads, how it is arranged and how it behaves; the same design system, never the same block in other colours.' };
// the canvas of a new block: what the thread made so far (its last block, its CSS from the change) and the site's blocks a new name must not be
function blockReply(ctx, page, body, t, text, o) { const pid = page.id;
  return { stream: (async function* () {
    const ds = await o.dsP;
    // the block made so far: this thread's, else the one the canvas is on (made in another thread, kept in the site's list)
    const asked = typeof body.reach.newBlock.name === 'string' && /^[a-z0-9-]{1,60}$/.test(body.reach.newBlock.name) ? body.reach.newBlock.name : null;
    // (a thread can hold several blocks, FEEDBACK F40: the block and the directions made from it. The one asked about is the one named;
    // with no name, or a name of before a revision renamed it, the thread's own block, never the last direction made)
    const liveB = t.entries.filter((e) => e.proposal?.block && !e.proposal.replacedBy);
    let cur = (asked ? liveB.filter((e) => e.proposal.block.name === asked).at(-1) : null)?.proposal;
    if (!cur && asked) { const c = (await siteChanges(ctx, body.url)).filter((x) => x.block?.name === asked && x.shown !== false).at(-1); if (c) cur = { id: c.proposalId, block: c.block, ops: c.ops }; }
    if (!cur) cur = (liveB.filter((e) => !e.proposal.block.direction && !e.proposal.block.spun).at(-1) || liveB.at(-1))?.proposal;
    const blocks = [...new Set((Array.isArray(body.reach.newBlock.blocks) ? body.reach.newBlock.blocks : []).filter((b) => typeof b === 'string' && /^[a-z0-9-]{1,60}$/.test(b)))].slice(0, 300);
    const made = cur ? { ...cur.block, id: cur.id, css: (cur.ops || []).filter((x) => x.op === 'style').map((x) => x.css).join('\n') } : null;
    const forT = typeof body.reach.newBlock.for === 'string' && /^t_[a-z0-9]{1,40}$/.test(body.reach.newBlock.for) ? body.reach.newBlock.for : (made?.for || null); // the page thread it was asked from
    // asked with one of its looks selected on the board: what it makes starts from that look (a variant of a direction), its classes kept under it
    const lookFrom = made ? [...new Set((Array.isArray(body.reach.newBlock.from) ? body.reach.newBlock.from : []).filter((c) => typeof c === 'string' && LOOK.test(c) && c !== made.name && c.length <= 40))].slice(0, 6) : [];
    // what the site's own CSS gives every page (its custom properties, its button, its fonts): what a block is written on and checked
    // against, whether or not its design system was read; where it was not, said before anything is made, once in the thread (F38)
    // (and what the page and the site are about, for the words of a block that is not there yet: read at the same time)
    const get = ctx.fetch || globalThis.fetch;
    const [site, about] = await Promise.all([siteCssFor(body.url, get, typeof body.reach.newBlock.vars === 'string' ? body.reach.newBlock.vars.slice(0, 12000) : '').catch(() => null), made ? null : siteAbout(body.url, get).catch(() => null)]);
    const unread = designUnreadSays(ds, site); const first = !!unread && !t.entries.some((e) => e.designUnread === true);
    // (read now, and said not to be before: what was said stays in the thread, and is no longer how it is)
    const read = (l) => { let was = false; for (const e of l || []) if (e.designUnread === true) { e.designUnread = 'was'; was = true; } return was; };
    if (ds?.state === 'read' && read(t.entries)) await locked(pageTurn(ctx.space, pid), async () => { const all = await loadThreads(ctx, pid); const ft = all.find((x) => x.id === t.id); if (ft && read(ft.entries)) await saveThreads(ctx, pid, all); });
    if (first) { const e = { id: mkId('e'), author: 'stardust', text: unread, at: now(), designUnread: true };
      await locked(pageTurn(ctx.space, pid), async () => { const all = await loadThreads(ctx, pid); const ft = all.find((x) => x.id === t.id); if (ft) { ft.entries.push(e); await saveThreads(ctx, pid, all); } }); t.entries.push(e); }
    yield { ...designEvent(ds, { made: 'This block' }), ...(first ? { said: unread, brief: designUnreadBrief(ds, site) } : {}) };
    const doc = { kind: 'canvas', threadId: t.id, pageId: pid, url: clip(body.url, 400), space: ctx.space || '', ...relayOf(body), newBlock: true, block: made?.name || '', blocks, made, reach: null, ...packOf(ctx, ds), site, ...(!made && t.twin ? { twin: t.twin } : {}), ...(forT ? { for: forT } : {}), ...(nodeId(body.from) ? { from: body.from } : {}), ...(lookFrom.length ? { lookFrom } : {}) };
    // what it would read first, given now (fewer round trips before it makes anything): the design system, and the block so far
    const given = [ds.pack ? `The site's design system (already read for you):\n${designFor(ds.pack, { task: 'generate' })}` : '', siteCssText(site), siteAboutText(about), made ? `The block so far, ${made.name} ("${made.title}"), its looks: ${(made.contract?.looks || []).map((l) => l.class || l.name).join(', ')}.\nIts CSS:\n${clip(made.css, 9000)}\nIts contract: ${clip(JSON.stringify(made.contract), 3000)}\nIts sample content:\n${clip(made.sample, 3000)}` : ''].filter(Boolean).join('\n\n');
    const on = lookFrom.length ? ` The request is about its look ${lookFrom.join(' + ')} (selected on the board): a new look asked for here is a variant of that look, drawn with its classes (.${made.name}.${lookFrom.join('.')}) and the new look's together; write only what the new look changes from it, every selector at .${made.name}.<new class>. A change to that look itself is make_look with its class.` : '';
    const brief = await memoryBrief(ctx, page, body.url, { reach: 'block', blocks: [made?.name || asked].filter(Boolean) });
    const input = `${text}\n\n(This is the canvas of a new block${made ? `: the block made here is ${made.name}; a new look of it is make_look, a change of the block itself make_block.${on}` : `: make it with make_block.${t.twin ? TWIN_SAYS[t.twin.n] : ''}`})${t.about && !made ? `\n\n${aboutText(t.about)}` : ''}${given ? `\n\n${given}` : ''}${brief ? `\n\n${brief}` : ''}`;
    const rv = reviewOf(body.review);
    yield* engineStream(ctx, pid, t, text, { kind: 'canvas', doc, input: rv ? reviewInput(input, rv) : input, target: { selector: t.selector, html: '', css: '' } });
  })() };
}
// what a variant keeps of the page's own metadata: how the site draws it, not what is the page's own (site-write.mjs drawnMetaOf)
const pageMetaOf = drawnMetaOf;
// each set of variants has a folder of its own among the page's variants (and, for its new blocks, a branch of its own): a later set never
// overwrites an earlier one's pages or code
const setPath = (setId) => `set-${String(setId).toLowerCase().replace(/[^a-z0-9]/g, '').slice(-6)}`;
const varKey = (ctx, pid) => `variants:${pid}${ctx.space ? `:${ctx.space}` : ''}`;
// a variant's record, for its own page (why it is there, and the looks and blocks made for it, drawn there until their code is on the site)
const ofKey = (site, path, space) => `variantof:${site.org}/${site.site}${path}${space ? `:${space}` : ''}`;
const variantRecord = (url, set, v) => ({ page: url.split(/[?#]/)[0], ...v, html: undefined, made: usedMade(set.made || { looks: [], blocks: [] }, [v]), findings: set.findings, intent: set.intent });
// Sharing a set before its code is on GitHub: a copy of it in the page's shared list, which every space's canvas reads, and each variant's
// record under a key of no space ("::shared", which no space name can make), which every space's variant page reads; unshared, both go
const sharedKey = (pid) => `variants-shared:${pid}`;
async function shareSync(ctx, pid, url, set) { const on = !!set.shared; const list = (await ctx.store.get(sharedKey(pid))) || []; const { doc, ...copy } = set;
  await ctx.store.put(sharedKey(pid), [...list.filter((x) => x?.id !== set.id), ...(on ? [{ ...copy, space: ctx.space || '' }] : [])].slice(-20));
  const site = edsOf(url); if (site) for (const v of set.variants || []) await ctx.store.put(`${ofKey(site, v.path, '')}::shared`, on ? variantRecord(url, set, v) : null); }
// where a page's variants are kept: among the site's drafts, under the page's own path (site-write.mjs: /drafts/stardust/<page path>/variants)
const varsBase = (url) => variantsFolder(new URL(url).pathname);
// The page's usage data as findings (findings.mjs), kept by the memory's store (the person's): they take the place of what the page's usage
// data gave before. A run's brief reads them; a failure to keep them never stops the data view.
const USAGE = ['optel', 'skill'];
// the kinds of finding a usage read gives (friction and evidence skills keep theirs: findings/keep)
const USAGE_KINDS = ['traffic', 'reach', 'audience', 'flow'];
async function keepFindings(ctx, url, pid, data) { const list = findingsOfData(data);
  try { await memoryFor(ctx).saveFindings(pid, { site: siteOf(url, ctx.profiles), replace: USAGE, kinds: USAGE_KINDS, list }); } catch (e) { console.error('[findings]', e?.message || e); } return list; }
// Is any usage data known for this page: read before, found by the browser, or a source with its key
async function usageKnown(ctx, page, url, body) { if (await ctx.store.get(`variantsdata:${page.id}${ctx.space ? `:${ctx.space}` : ''}`).catch(() => null)) return true;
  if ((await memoryFor(ctx).findings(page.id).catch(() => [])).some((f) => USAGE_KINDS.includes(f.kind) || f.kind === 'friction')) return true; const src = await sourceOf(ctx, url, body.dataFrom).catch(() => null); return !!src && !!(await hasKey(ctx, url, src).catch(() => false)); }
// The data view (C3): the page's Optel read (its production path, profiles' sources), as the flow, its blocks, the groups worth a variant and
// the default follow-up; kept for the generation that follows
async function variantsData(ctx, page, url, body) { const src = await sourceOf(ctx, url, body.dataFrom); if (!src) return err('no page');
  return { stream: (async function* () { const order = (Array.isArray(body.blocks) ? body.blocks : []).filter((b) => typeof b === 'string' && /^[a-z0-9-]{1,60}$/.test(b)).slice(0, 60); const index = pageIndexOf(body.page);
    for await (const ev of optelRead(ctx, { ...src, url, force: !!body.force }).stream) { if (ev.type !== 'pack') { yield ev.type === 'error' && ev.message === 'nokey' ? { type: 'error', message: `There is no usage data key for ${src.domain} yet.`, code: 'nokey', domain: src.domain } : ev; if (ev.type === 'error') return; continue; }
      // (index: the page's own blocks, as its browser lists them: the view and the friction are placed on them and said in their words)
      const data = { ...dataView(ev.pack, { blocks: order, page: index }), source: { domain: src.domain, path: src.path, mapped: src.mapped } }; await ctx.store.put(`variantsdata:${page.id}${ctx.space ? `:${ctx.space}` : ''}`, data); await keepFindings(ctx, url, page.id, data);
      // friction, from the same read (with the extension its background reads it and sends it: findings/keep)
      if (index) try { const list = frictionFindings(frictionOfPack(ev.pack, { page: { domain: src.domain, path: src.path }, index }), { at: now() });
        await memoryFor(ctx).saveFindings(page.id, { site: siteOf(url, ctx.profiles), replace: ['optel'], kinds: ['friction'], sourceIds: [FRICTION], list }); } catch (e) { console.error('[friction]', e?.message || e); }
      yield { type: 'data', data }; } })() }; }
// N variants (3 by default) in a thread of the page: the creator's follow-up and context, the data's facts; the blocks they need, then each variant
// What a run wrote, as it streamed it. A thread read from the store right after a run can be the thread as it was before (a Worker's KV
// serves a stale copy for up to a minute), so what the run streamed is added to what the store reads: nothing it made goes missing.
async function* tapEntries(gen, into) { let r; while (!(r = await gen.next()).done) { const ev = r.value; if (ev?.type === 'result' && ev.entry?.id) into.set(ev.entry.id, ev.entry); yield ev; } return r.value; }
// the page's blocks as the site draws them (the overlay's first instance of each): for the looks a variant needs, written on that markup
const renderedOf = (list) => (Array.isArray(list) ? list : []).filter((r) => typeof r?.block === 'string' && BLOCK_NAME.test(r.block)).slice(0, 24)
  .map((r) => ({ block: r.block, classes: (Array.isArray(r.classes) ? r.classes : []).filter((c) => typeof c === 'string' && /^[a-z0-9][a-z0-9-]{0,60}$/.test(c)).slice(0, 8), html: clip(r.html, 9000), css: clip(r.css, 7000) }));
// a look's classes that match nothing in its block as the site draws it (a selector written on a guess at the markup): what to say, else ''
export function unmatched(css, rendered, block, cls) { const r = (rendered || []).find((x) => x.block === block); if (!r?.html) return '';
  const have = new Set([...r.html.matchAll(/\sclass="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter(Boolean)); const said = new Set([block, cls, 'block', ...r.classes]);
  const miss = [...new Set([...String(css || '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{[^{}]*\}/g, '{}').matchAll(/\.(-?[a-z_][\w-]*)/gi)].map((m) => m[1]))].filter((c) => !said.has(c) && !have.has(c) && !/^(is-|has-|in-view|active|open|selected|visible|hidden)/.test(c));
  return miss.length ? `these classes are nowhere in the ${block} block as the site draws it: ${miss.slice(0, 8).map((c) => `.${c}`).join(', ')} (read_block shows its markup)` : ''; }
// a media query of a look's own that only the narrowest phones meet (max-width under 600px): its width, else null
export function narrowMedia(css) { const w = [...String(css || '').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/@media[^{]*?(?:max-width\s*:\s*|width\s*<=?\s*)(\d+(?:\.\d+)?)px/gi)].map((m) => Number(m[1])).filter((n) => n < 600); return w.length ? Math.min(...w) : null; }
// a look for one device: its CSS within the block's own breakpoint (its CSS's first min-width, else 768px); for every device, as written
export function deviceCss(css, device, blockCss = '') { if (!device || !String(css || '').trim()) return css;
  const bp = Number(/@media[^{]*?(?:min-width:\s*|width\s*>=\s*)(\d+)px/i.exec(String(blockCss || ''))?.[1]) || 768;
  return `@media ${device === 'phone' ? `(max-width: ${bp - 1}px)` : `(min-width: ${bp}px)`} {\n${css}\n}`; }
// a look that addresses the block's markup by position, not by its classes (the same position holds different things in different instances):
// what to say, else ''
export function positional(css) { const sels = String(css || '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{[^{}]*\}/g, '{}').split(/[{},]/).map((x) => x.trim()).filter((x) => x && !x.startsWith('@'));
  const hits = [...new Set(sels.flatMap((x) => x.match(/:(first|last|nth|only)-(child|of-type)(\([^)]*\))?|:has\(|>\s*div\b|(^|\s)\*(\s|$)/g) || []).map((m) => m.trim()))];
  const n = sels.filter((x) => /:(first|last|nth|only)-(child|of-type)|:has\(|>\s*div\b|(^|\s)\*(\s|$)/.test(x)).length;
  return n >= 2 ? `${n} of its selectors find the markup by position (${hits.slice(0, 5).join(', ')}), not by the classes the site gives it: in another instance that position holds something else (a scroll arrow for a button); write them on the block's classes as read_block shows them` : ''; }
// what a set's variants use of what the run made
const usedMade = (made, variants) => { const lk = new Set(variants.flatMap((v) => (v.looks || []).map((x) => `${x.block} ${x.class}`))); const bl = new Set(variants.flatMap((v) => v.blocks || []));
  return { looks: made.looks.filter((x) => lk.has(`${x.block} ${x.class}`)), blocks: made.blocks.filter((b) => bl.has(b.name)) }; };
const withStreamed = (stored, streamed) => { const m = new Map((stored || []).map((e) => [e.id, e])); for (const [id, e] of streamed) if (!m.has(id)) m.set(id, e); return [...m.values()].sort((a, b) => String(a.at || '').localeCompare(String(b.at || ''))); };
// runs started together by one press ("Do these"): what the overlay sends of them, kept on each run's thread, so they are shown as one
const groupOf = (g) => (g && typeof g === 'object' && /^[\w-]{1,40}$/.test(g.id || '') ? { id: g.id, n: Math.max(1, Math.min(20, Math.round(Number(g.n)) || 1)), says: clip(typeof g.says === 'string' ? g.says : '', 300) } : null);
// what was guessed of a request: by who read it (intake.mjs), a list of short sentences; by who makes it (its plan's `assumed`), one
const saidOf = (list) => { const l = (Array.isArray(list) ? list : []).filter((x) => typeof x === 'string' && x.trim()).map((x) => clip(x.trim(), 300)).slice(0, 4); return l.length ? l : null; };
const guessed = (args) => { const x = typeof args?.assumed === 'string' ? args.assumed.replace(/\s+/g, ' ').trim() : ''; return x && !/^(?:none|nothing|no|n\/a|-)\W*$/i.test(x) ? { assumed: clip(x, 240) } : {}; };
// A run's set, written down once it has ended: by the stream that started it, or, when that stream ended first (the tab was closed), by the next
// reading of the page's sets (setsDue). due: what the run started with (kept then); entries: its thread's. The first to come writes it.
// how a run was asked for, beside its words: enough to ask for the same again after its tab was closed. `whole` only when nothing else went with it
const ASKED_MORE = ['context', 'constraints', 'findings', 'intents', 'only', 'audience', 'looks', 'about'];
const askedOf = (body) => ({ ...(Number.isInteger(body.n) && body.n > 0 && body.n < 10 ? { n: body.n } : {}), ...(nodeId(body.from) ? { from: nodeId(body.from) } : {}), ...(ASKED_MORE.every((k) => { const v = body[k]; return !v || (typeof v === 'string' ? !v.trim() : typeof v === 'object' && !Object.keys(v).length); }) ? { whole: true } : {}) });
const dueKey = (ctx, pid) => `variantsdue:${pid}${ctx.space ? `:${ctx.space}` : ''}`;
const setDown = (ctx, page, due, all) => locked(dueKey(ctx, page.id), () => setWrite(ctx, page, due, all));
async function setWrite(ctx, page, { url, base, intent, findings }, all) {
  const changed = base.output === 'changed-page'; const { followUp, context: more, threadId } = base; const setId = base.id; const { path } = base.doc; const site = siteOf(url, ctx.profiles); const mem = memoryFor(ctx);
  const over = async () => { const l = (await ctx.store.get(dueKey(ctx, page.id))) || []; if (l.some((d) => d.base.id === setId)) await ctx.store.put(dueKey(ctx, page.id), l.filter((d) => d.base.id !== setId)); };
  const sets = (await ctx.store.get(varKey(ctx, page.id))) || []; const had = sets.find((x) => x.id === setId); if (had) { await over(); return { set: had, keep: null }; }
  // the set as made: each variant's last version (a later one of the same name takes its place), kept for the page canvas and the explain card
  // (each a draft: nothing is written to DA until the creator saves it, variants/written)
  const vs = new Map(); for (const e of all) if (e.variant && !e.variant.replacedBy) vs.set(e.variant.slug, { ...(({ html, callId, plan, ...v }) => v)(e.variant), draft: true });
  // (a changed page's one draft answers its plan's one item, whatever slug it was written under: its probe and records find it by that slug)
  if (changed) { const its = all.filter((e) => e.plans).at(-1)?.plans.items; if (its?.length === 1 && vs.size === 1) its[0].slug = [...vs.keys()][0]; }
  // the looks and blocks made in the run, the ones its variants use: the page canvas draws them in the frames before any code is on the site
  const st = { ...base, variants: [...vs.values()], made: usedMade(variantsMade(all), [...vs.values()]) }; sets.push(st);
  // each variant's probes: the measure its intent is judged by, its number today (docs/MEASURES.md)
  // (each variant judged by its own intent from the plan: what it answers, the findings it cites, the goal the plan gives it; else the run's)
  const planned = all.filter((e) => e.plans).at(-1)?.plans.items || []; const variantIntent = (pi) => ({ id: intentId('variant', page.id, setId, pi.slug), says: pi.intent, rests: pi.cites, ...(pi.goal ? { goal: pi.goal } : {}) });
  const byPlan = Object.fromEntries(planned.filter((pi) => pi.intent).map((pi) => [pi.slug, variantIntent(pi)]));
  await measureSet(ctx, page.id, { set: st, intent, intents: byPlan, findings, entries: all, words: `${followUp} ${more}` }).catch((e) => console.error('[measures]', e?.message || e));
  await ctx.store.put(varKey(ctx, page.id), sets.slice(-10)); await over();
  // the run's record: each variant, look and block it made (a draft), its words after the run (the response's job: nobody waits for it)
  // each variant answers its own intent (a competing intent, or a competing way to meet the stated one), kept as a proposed intent; each change
  // of its plan is recorded with its kind, that intent and the findings it cites
  const keep = async () => { const ids = new Map();
    for (const v of st.variants) { const pi = planned.find((x) => x.slug === v.slug); if (!pi?.intent) continue; const it = intentOf({ id: intentId('variant', page.id, setId, v.slug), says: pi.intent, ...(pi.for ? { who: { label: pi.for } } : {}), ...(pi.goal ? { goal: pi.goal } : {}), reach: 'page', where: { site: site || undefined, page: path }, rests: pi.cites, source: pi.cites.length ? 'proposed' : 'stated', status: 'proposed' });
      if (!it.error && !checkIntent(it, findings).length) { await mem.saveIntent(page.id, it, { site }).catch(() => {}); ids.set(v.slug, it.id); } }
    const of = (v) => ids.get(v.slug) || (intent?.id); const byLook = new Map(); const byBlock = new Map();
    for (const v of st.variants) for (const c of planned.find((x) => x.slug === v.slug)?.changes || []) { if (c.kind === 'block' && c.name) byBlock.set(c.name, { c, v }); else if (c.name && c.block) byLook.set(`${c.block} ${c.name}`, { c, v }); }
    const inner = st.variants.flatMap((v) => (planned.find((x) => x.slug === v.slug)?.changes || []).filter((c) => !c.name || (c.kind !== 'block' && !c.block)).map((c) => ({ what: c.what, kind: c.kind, in: `variant:${v.path}`, intent: of(v), cites: c.cites, choice: c.choice, block: c.block })));
    return keepRun(ctx, page, url, { action: changed ? 'changed-page' : 'variants', asked: `${followUp}${more ? `\n\n${more}` : ''}`, intent: intent?.id, findings: findings.map((f) => f.id), ref: { set: setId, thread: threadId },
      changes: [...st.variants.map((v) => ({ ...variantChange(v), ...(changed && v.name ? { named: true } : {}), intent: of(v), cites: planned.find((x) => x.slug === v.slug)?.cites })), ...inner,
        ...st.made.looks.filter((l) => !l.given).map((l) => { const p = byLook.get(`${l.block} ${l.class}`); return { ...lookChange(l), ...(p ? { kind: p.c.kind === 'behaviour' || l.js ? 'behaviour' : 'design', intent: of(p.v), cites: p.c.cites, choice: p.c.choice } : {}) }; }),
        ...st.made.blocks.map((b) => { const p = byBlock.get(b.name); return { ...blockChange(b), ...(p ? { intent: of(p.v), cites: p.c.cites } : {}) }; })] }); };
  return { set: st, keep }; }
// the page's runs that ended with nobody there: their sets, written down now. A run that made nothing has none; one whose comment is gone neither
async function setsDue(ctx, page) { const due = (await ctx.store.get(dueKey(ctx, page.id))) || []; if (!due.length) return; const threads = await loadThreads(ctx, page.id);
  for (const d of due) { const t = threads.find((x) => x.id === d.base.threadId); const old = Date.now() - Date.parse(d.at) > 86400e3;
    if (t?.engine?.done && t.entries.some((e) => e.variant && !e.variant.replacedBy)) { const { keep } = await setDown(ctx, page, d, t.entries); if (keep) { const k = keep().catch((e) => console.error('[records]', e?.message || e)); if (ctx.waitUntil) ctx.waitUntil(k); else await k; } }
    else if (old || t?.engine?.done) await locked(dueKey(ctx, page.id), async () => ctx.store.put(dueKey(ctx, page.id), ((await ctx.store.get(dueKey(ctx, page.id))) || []).filter((x) => x.base.id !== d.base.id))); } }
async function variantsMake(ctx, page, body) {
  if (!ctx.engine || ctx.env?.SL_ENGINE === 'off') return err('Page variants need Stardust\'s engine, which is off on this server.', 409);
  const followUp = clip(body.followUp, 3000).trim(); if (!followUp) return err('Say what the variants are for.'); const more = clip(body.context, 8000).trim();
  // the output (DESIGNER.md, Outputs): variants of the page (2 to 6 drafts, or one), or a changed page (one draft answering the request, saved
  // as a version of the page); act or ask (step 5) will pick it, until then the overlay does (outputOf)
  const output = OUTPUTS.includes(body.output) ? body.output : 'variants'; const changed = output === 'changed-page';
  const n = changed ? 1 : Number.parseInt(body.n, 10) > 0 ? Math.min(6, Number.parseInt(body.n, 10)) : null; // none: one for each audience Stardust finds (at most 6)
  // files the creator attached (the board's, as a new page's): their text and pictures go to Stardust with the request
  const refs = (Array.isArray(body.refs) ? body.refs : []).filter((x) => typeof x === 'string' && /^[a-z0-9_-]{4,60}$/i.test(x)).slice(0, 20);
  // (each file evidence or content: the creator's toggle, else evidence for the variants of a page: attachments.mjs)
  const pk = refs.length ? await boardPack(ctx, body.board, refs, 20, rolesOf(refs, body.refsAs, 'variants')) : null; if (refs.length && !pk.refs.length) return err('Those attachments are no longer there.', 404);
  const data = await ctx.store.get(`variantsdata:${page.id}${ctx.space ? `:${ctx.space}` : ''}`); const threads = await loadThreads(ctx, page.id); const at = now(); const setId = mkId('vs');
  // variants of a variant (the board, a variant selected): that variant's document is the page the run starts from, its sections numbered
  // (its document: in this space's threads, else in the thread of the space that shared it; an older variant is known by its path)
  const fromNode = nodeId(body.from)?.startsWith('variant:') ? body.from : null; const isBase = (x) => (x.node === fromNode || `variant:${x.variant?.path}` === fromNode) && x.variant?.html && !x.variant.replacedBy;
  let baseE = fromNode ? threads.flatMap((x) => x.entries).reverse().find(isBase) : null;
  if (fromNode && !baseE) { const sh = ((await ctx.store.get(sharedKey(page.id))) || []).find((x) => (x?.variants || []).some((v) => `variant:${v.path}` === fromNode));
    if (sh) baseE = (await loadThreads({ ...ctx, space: sh.space || '' }, page.id)).find((x) => x.id === sh.threadId)?.entries.slice().reverse().find(isBase) || null; }
  if (fromNode && !baseE) return err('That variant is not here any more.', 404); const basePlain = baseE ? (/<main[^>]*>([\s\S]*)<\/main>/i.exec(baseE.variant.html)?.[1] || '') : '';
  // what the run rests on: the page's usage data as findings, as kept when it was read (read before findings were kept: converted now)
  // and the findings the creator picked from their evidence files before the run (findings/attachments)
  const mem = memoryFor(ctx); const all = await mem.findings(page.id).catch(() => []); const kept = all.filter((f) => USAGE.includes(f.source?.kind));
  const picked = new Set((Array.isArray(body.findings) ? body.findings : []).filter((x) => typeof x === 'string')); const fromFiles = all.filter((f) => f.source?.kind === 'attachment' && picked.has(f.id));
  const findings = [...(kept.length ? kept : data ? findingsOfData(data) : []), ...fromFiles];
  // (the run's first entry is what the person asked, in their words only: what they gave with it, the usage data's box, their notes, is kept
  // beside it as given, never added to their words: a run's title is its request)
  const given = body.looks === undefined ? [] : looksGiven(threads, body.looks); if (!given || (body.looks !== undefined && !given.length)) return err('A look chosen for these variants is not here any more. Nothing was made.', 409);
  const t = { id: mkId('t'), kind: 'designer', selector: 'main', offset: { x: 0.5, y: 0 }, label: changed ? 'A changed page' : 'Variants of this page', title: changed ? 'A changed page' : 'Variants of this page', createdAt: at, variants: { setId, asked: askedOf(body), ...(changed ? { output } : {}), ...(groupOf(body.group) ? { group: groupOf(body.group) } : {}), ...(saidOf(body.assumed) ? { assumed: saidOf(body.assumed) } : {}) }, entries: [{ id: mkId('e'), author: 'designer', text: followUp, ...(more ? { given: more } : {}), at, ...(pk?.refs.length ? { refs: pk.refs.map((r) => ({ id: r.id, label: r.label, kind: r.kind, ...(r.thumb ? { thumb: r.thumb } : {}) })) } : {}) }, ...given] };
  await onThreads(ctx, page.id, (list) => saveThreads(ctx, page.id, [...list, t])); const dsP = designOf(ctx, sourceFor(ctx, body.url, ctx.ghToken)).catch((e) => ({ state: 'error', error: e.message }));
  let done; const job = new Promise((res) => { done = res; }); // the run's record, written after the stream (the response's job)
  return { stream: (async function* () { try { yield* run(); } finally { done(null); } })(), job };
  async function* run() { yield { type: 'thread', thread: t }; const ds = await dsP; yield designEvent(ds);
    const url = clip(body.url, 400); const doc = { kind: 'variants', threadId: t.id, pageId: page.id, url, space: ctx.space || '', ...relayOf(body), path: new URL(url).pathname, variantsBase: `${varsBase(url)}/${setPath(setId)}`, n, setId, ...(changed ? { output } : {}), ...(fromNode ? { from: fromNode } : {}), findings: findings.map((f) => f.id), says: Object.fromEntries(findings.map((f) => [f.id, clip(f.says, 160)])), pageMeta: pageMetaOf(body.pageMeta), rendered: renderedOf(body.rendered), ...pageBlocks(body), ...packOf(ctx, ds), target: { selector: 'main' } };
    // the creator's request is the run's intent (stated, chosen), resting on the findings: kept with the person's memory, named in the set
    // (an intent chosen in the define stage is the run's own, as kept; else the creator's request is, stated)
    const site = siteOf(url, ctx.profiles); const kept0 = Array.isArray(body.intents) && body.intents.length === 1 ? (await mem.intents(page.id).catch(() => [])).find((x) => x.id === String(body.intents[0]) && x.status === 'chosen') : null;
    const intent = kept0 ? intentOf(kept0) : intentOf({ id: intentId('variants', page.id, setId), says: followUp, reach: 'page', where: { site: site || undefined, page: doc.path }, rests: findings.map((f) => f.id), source: 'stated', status: 'chosen' });
    // Who the run is for, and what a changed page is called: read from the request in code (designer.mjs whoOf, requestName), never from the
    // findings, the memory or the agent. The request's own words, the intent the creator chose (its group, when it has one), or the audience
    // the routing gives (body.audience). A changed page that names no group is for every visitor: its plan and its draft name none, and no
    // look of it is for one device unless the request names one. Variants keep the groups they are made for (competing intents), unless
    // the routing gives the run its audience.
    const says = !intent.error && kept0 ? intent.says : followUp; const who = whoOf(says, { groups: [...(data?.groups || []).map((g) => g?.label), ...findings.map((f) => f.who?.label)], audience: clip(body.audience, 160) || (kept0 && !intent.error ? intent.who?.label : '') || '' });
    if (changed) { doc.name = requestName(says); if (body.titled === true) doc.titled = { says: clip(says, 1000), groups: (data?.groups || []).map((g) => clip(g?.label, 160)).filter(Boolean).slice(0, 8), audience: who.group || '' }; if (who.group) doc.for = who.group; else doc.forAll = true; if (who.device) doc.oneDevice = true; } else if (clip(body.audience, 160).trim()) doc.for = who.group;
    if (!kept0 && !intent.error && !checkIntent(intent, findings).length) { await mem.saveIntent(page.id, intent, { site }).catch((e) => console.error('[intents]', e?.message || e));
      await keepRecord(ctx, page, url, { action: 'intent', step: 'chosen', intent: intent.id, says: intent.says, findings: intent.rests, ref: { set: setId, thread: t.id }, changes: [] }); }
    // what the person's memory holds for this page (records.mjs briefText), filtered by the run's reach (the page) and its blocks
    const brief = await memoryBrief(ctx, page, url, { reach: 'page', blocks: doc.blocks || [] });
    // friction's usual remedies in the agent's instructions (decided 4): the catalogue, or the site's instruction skill's
    const eds = edsOf(url); doc.remedies = remediesText(eds ? await ctx.store.get(skillsKey(eds)).catch(() => []) : []);
    const usage = await usageForUrl(ctx.store, doc.url); const how = usage ? `\n\nHow this site writes its blocks (block (uses): its looks and how often):\n${usageText(usage)}` : '';
    // the page's own content as the creator's browser read it (it has the site's login, when there is one), else read here
    const ownPlain = basePlain || (typeof body.plain === 'string' && body.plain.length > 20 ? body.plain.slice(0, 400000) : ''); if (ownPlain) doc.ownPlain = ownPlain;
    const own = ownPlain ? sectionsOf(ownPlain) : await pageSections(doc.url, doc.path);
    // what the run needs before it starts: missing, it stops and says what, rather than designing on a guess
    const lack = preflight({ own, rendered: doc.rendered, blocks: doc.blocks, design: ds, requireDesign: body.requireDesign === true });
    // the design system not read as asked (no token, a token GitHub refuses, a repository it cannot see): said in the run's thread, no stop
    const dsSaid = !lack.length ? (ds.state === 'no-source' ? DESIGN_UNREAD : designNote(ds, { made: 'This' })) : null;
    if (dsSaid) await onThreads(ctx, page.id, async (all) => { const ft = all.find((x) => x.id === t.id); if (ft) { ft.entries.push({ id: mkId('e'), author: 'stardust', text: dsSaid, at: now(), designUnread: true }); await saveThreads(ctx, page.id, all); } });
    // (what to do next is said for what is missing: the page read again for its own content and blocks; a token for the design system)
    if (lack.length) { const message = `Stardust stopped before making the variants: ${lack.join('; ')}. Nothing was made${lack.every((l) => /design system/.test(l)) ? '.' : '; open the page again and retry, and tell us if it stays so.'}`;
      await onThreads(ctx, page.id, async (all) => { const ft = all.find((x) => x.id === t.id); if (ft) { ft.entries.push({ id: mkId('e'), author: 'stardust', text: message, at: now(), stopped: lack }); await saveThreads(ctx, page.id, all); } });
      yield { type: 'error', message }; return; }
    const secs = own?.length ? `\n\nThe page's sections, numbered (a variant keeps them by number: {"from": n}):\n${sectionsText(own)}` : '';
    const files = piInput((pk?.content || []).filter((b) => b.type === 'image' || b.type === 'text'));
    // the page as it is drawn (step 5): its outline as measured on the canvas, and with the extension pictures of it
    const outline = (Array.isArray(body.outline) ? body.outline : []).map((x) => clip(x, 400)).filter(Boolean).slice(0, 70); const seen = reviewOf({ images: (Array.isArray(body.pictures) ? body.pictures : []).slice(0, 3) })?.images || [];
    const drawn = `${outline.length ? `\n\nThe page as it is drawn, measured (its sections numbered as above):\n${outline.join('\n')}` : ''}${seen.length ? `\n\n${seen.length} picture${seen.length === 1 ? '' : 's'} of the page as it is drawn come${seen.length === 1 ? 's' : ''} with this request.` : ''}`;
    // the brief in a designer's order (designer.mjs designBrief): the intent, its findings (cut: about a dozen ticked, each with its id to cite;
    // the rest left out), the content given, the constraints, the memory, the output and its reach; then the page as it is, the material
    const db = designBrief({ intent: intent.error ? { says: followUp, source: 'stated' } : { id: intent.id, says: kept0 ? intent.says : followUp, source: kept0 ? intent.source : 'stated' }, findings, picked: fromFiles.map((f) => f.id), tick: Array.isArray(body.tick) ? body.tick.map(String) : [], only: Array.isArray(body.only) ? body.only.map(String).slice(0, 40) : null,
      content: more, files: pk?.refs.length || 0, constraints: clip(body.constraints, 3000), memory: brief,
      output: changed ? { what: `a changed page: one draft of the page ${doc.path} that answers the request (one variant in the plan, its intent the request's; not competing intents), a whole page, under ${doc.variantsBase}/; saved later as a version of the page. ${doc.forAll ? `It is for every visitor of the page${doc.oneDevice ? '' : ', on any device'}: the request names no group, so the plan's "for" and the draft's audience stay empty${doc.oneDevice ? '' : ' and no look is for one device'}. What the findings, the content given or the memory say of a group of visitors is evidence for the change, never who it is for` : `It is for ${doc.for}, as the request says`}${doc.titled ? ". The plan's title is what the creator will see it called: two to six words that name the change (\"A calmer opening\"), not the request repeated, and no group of visitors" : ''}`, reach: 'this page, as a version of it: no block\'s code for every page, no other page, no design system' }
        : { what: `${n ? `${n} variant${n === 1 ? '' : 's'}` : 'one variant for each intent (at most 6)'} of the page ${doc.path}, each a whole page and a draft, under ${doc.variantsBase}/`, reach: 'this page, as its variants: no block\'s code for every page, no other page, no design system' } });
    const text = `${baseE ? `These variants are made from a variant of the page, "${baseE.variant.title || baseE.variant.slug}" (${clip(baseE.variant.intent, 300)}): its sections are the page's for this run, numbered below; keep what made it that variant unless the intent says otherwise.\n\n` : ''}${aboutFrom(body.about) ? `${aboutText(aboutFrom(body.about))}\n\n` : ''}${givenText(given)}${db.text}\n\nThe page as it is, the material for the variants:${secs}${drawn}${how}`;
    const pics = seen.flatMap((im) => [{ type: 'text', text: im.label || 'The page as it is drawn:' }, { type: 'image', data: im.data, mimeType: 'image/jpeg' }]);
    const input = (Array.isArray(files) && files.length) || pics.length ? [{ type: 'text', text }, ...(Array.isArray(files) ? files : []), ...pics] : text;
    // (what the set needs besides what the run writes, kept as the run starts: the run goes on without the tab that asked, this stream does not)
    const names = (l) => (Array.isArray(l) ? l : []).map((x) => clip(x, 80)).filter(Boolean).slice(0, 12); const theirs = body.own && typeof body.own === 'object' ? { with: names(body.own.with), without: names(body.own.without) } : null;
    const due = { at, url, base: { ...(theirs && (theirs.with.length || theirs.without.length) ? { own: theirs } : {}), id: setId, folder: `${varsBase(url)}/${setPath(setId)}`, at, threadId: t.id, ...(changed ? { output } : {}), ...(fromNode ? { from: fromNode } : {}), doc: (({ signals, made, ...d }) => d)(doc), followUp, context: more, data: data ? { facts: data.facts, groups: data.groups } : null, findings: findingsCard(findings), intent: intent.error ? null : { id: intent.id, says: intent.says } }, intent: intent.error ? null : intent, findings };
    await locked(dueKey(ctx, page.id), async () => ctx.store.put(dueKey(ctx, page.id), [...((await ctx.store.get(dueKey(ctx, page.id))) || []), due].slice(-10)));
    const streamed = new Map(); yield* tapEntries(engineStream(ctx, page.id, t, followUp, { kind: 'variants', doc, input, target: { selector: 'main', html: '', css: '' } }), streamed);
    const ft = (await loadThreads(ctx, page.id)).find((x) => x.id === t.id); const { set: st, keep } = await setDown(ctx, page, due, withStreamed(ft?.entries, streamed));
    if (keep) done(keep().catch((e) => console.error('[records]', e?.message || e)));
    yield { type: 'set', set: st }; }
}
async function variantsReview(ctx, page, body) {
  if (!ctx.engine) return err('Page variants need Stardust\'s engine, which is off on this server.', 409); const rv = reviewOf(body.review); if (!rv) return err('Nothing to look at.');
  const sets = (await ctx.store.get(varKey(ctx, page.id))) || []; const set = sets.find((x) => x.id === body.setId); if (!set?.doc) return err('no such set of variants', 404);
  const threads = await loadThreads(ctx, page.id); const t = threads.find((x) => x.id === set.threadId); if (!t?.engine?.conv) return err('That set has no conversation to go on with.', 409);
  // the looks against the design system's shapes and the block's parts (what a part's role takes), with what the drawn result measured
  const pk = set.doc.packKey ? await ctx.store.get(set.doc.packKey).catch(() => null) : null;
  if (pk) { const shapes = shapesOf(pk); for (const l of set.made?.looks || []) for (const f of roleFindings(l.css, { shapes, parts: partRolesOf(pk, l.block) })) rv.findings.push(`the ${l.class} look of ${l.block} (its CSS, against the design system): ${f}`); }
  { const e = { id: mkId('e'), author: 'designer', text: 'Look at the variants as written, and fix what is off.', at: now(), review: true }; await onThreads(ctx, page.id, (all) => { if (!caughtUp(threads, t, all)) return null; t.entries.push(e); return saveThreads(ctx, page.id, threads); }); }
  // the memory since the run: what of it was saved, discarded or taken back meanwhile (the rest of the brief came with the run)
  const url = set.doc.url || body.url; const brief = await memoryBrief(ctx, page, url, { reach: 'page', blocks: set.doc.blocks || [] }, { since: set.at }); const withBrief = (x) => (brief ? `${x}\n\n${brief}` : x);
  let done; const job = new Promise((res) => { done = res; });
  return { job, stream: (async function* () { try { const streamed = new Map(); yield* tapEntries(engineStream(ctx, page.id, t, 'review', { kind: 'variants', doc: set.doc, input: reviewInput(withBrief(rv.images.length ? 'These are the variants as written: first their new looks and blocks, each close up on a desktop and on a phone, then each page whole (desktop). Look at the new pieces first: that is where a variant is most likely to be off (a layout that breaks the block, a picture turned into a flat colour, an empty box, text hard to read); fix a look with make_look (the same block and class, its whole CSS), a block with make_block.' : 'The variants as written: no pictures this time, only what was measured on each as drawn in its frame, its new looks and blocks first (on a desktop and on a phone). Fix only what a measure shows is wrong: a look with make_look (the same block and class, its whole CSS), a block with make_block.'), rv), target: { selector: 'main', html: '', css: '' } }), streamed);
    // the set again: each variant's last version (a revision takes the earlier one's place); the revised ones named, to be written again
    const ft = (await loadThreads(ctx, page.id)).find((x) => x.id === t.id); const vs = new Map(); const list = withStreamed(ft?.entries, streamed); const since = list.findLastIndex((e) => e.review);
    for (const [i, e] of list.entries()) if (e.variant && !e.variant.replacedBy) vs.set(e.variant.slug, { v: (({ html, callId, plan, ...v }) => v)(e.variant), html: e.variant.html, fresh: i > since || streamed.has(e.id) });
    const all = (await ctx.store.get(varKey(ctx, page.id))) || []; const cur = all.find((x) => x.id === set.id); if (cur) { const urls = Object.fromEntries((cur.variants || []).map((v) => [v.path, v.url])); cur.variants = [...vs.values()].map(({ v }) => ({ ...v, ...(urls[v.path] ? { url: urls[v.path] } : { draft: true }) })); cur.made = usedMade(variantsMade(list), cur.variants); await ctx.store.put(varKey(ctx, page.id), all); }
    const savedAt = Object.fromEntries((cur?.variants || []).filter((v) => v.url).map((v) => [v.path, true]));
    // the review's record: the drafts and looks it made again (facts: no words but theirs; the creator said nothing here)
    const was = new Map((set.made?.looks || []).map((l) => [`${l.block} ${l.class}`, l.css])); const fresh = [...vs.values()].filter((x) => x.fresh).map(({ v }) => v);
    const relooked = (cur?.made?.looks || []).filter((l) => was.has(`${l.block} ${l.class}`) && was.get(`${l.block} ${l.class}`) !== l.css);
    done(keepRecord(ctx, page, url, { action: 'variants', step: 'review', intent: set.intent?.id, ref: { set: set.id, thread: t.id },
      changes: [...fresh.map((v) => ({ ...variantChange(v), status: 'made', why: 'made again after looking at the drafts' })), ...relooked.map((l) => ({ ...lookChange(l), status: 'made', why: 'made again after looking at the drafts' }))] }));
    yield { type: 'revised', setId: set.id, made: cur?.made || null, pages: fresh.map((v) => ({ path: v.path, html: vs.get(v.slug).html, slug: v.slug, draft: !savedAt[v.path] })) }; } finally { done(null); } })() };
}
// A new page looked at as it is drawn (pictures, and what was measured on it): its own conversation goes on, with what it knew, and mends what
// is off; the page made again takes the place of the one before
const PAGE_LOOK = `This is the page you made, as it is drawn: its new blocks close up on a desktop and on a phone, then the page whole on a desktop, from its top to its bottom. Look at it as the reader it is for, and go through the request: each thing it asks for is there, where it asks for it. Off is: a part of the request that is missing, words hard to read (over a picture above all), a heading and its block that do not start at the same left edge, a gap much wider or tighter than the others, a part that is thin or half empty, words cut or spilling, a block that does not hold on a phone, a picture that shows nothing of its part, a photo shown at an icon's size, a button or a last line that stands against the footer or the next ground, a control that does nothing or gets stuck, a main button that does not look like the site's main button. A block you made for this page is mended with make_block (the same name, the whole block); one made in Stardust before stays as it was made, with the content it was made with. The page is mended with make_page (the whole page) only when its sections or words must change, or when what is off comes from one of the site's own blocks: that block's code stays as it is, so the page goes round it (another of the site's blocks or looks for that part, plain content, the part in another place, a section style the site has), and it is never left because it is the site's. Then say what you put right in one sentence of at most 25 words, as the creator would see it ("The carousel's arrows could not be seen: they are white now"); when nothing was off, say so.`;
async function newPageReview(ctx, page, body) {
  if (!ctx.engine || ctx.env?.SL_ENGINE === 'off') return err('A new page needs Stardust\'s engine, which is off on this server.', 409); const rv = reviewOf(body.review); if (!rv) return err('Nothing to look at.');
  const threads = await loadThreads(ctx, page.id); const np = newPageIn(threads, body.threadId); if (!np) return err('That new page is not there any more.', 404); const { t } = np; if (!t.engine?.conv) return err('That page has no conversation to go on with.', 409); if (np.e.newPage.written) return err('That page is saved already.', 409);
  { const e = { id: mkId('e'), author: 'designer', text: 'Look at the page as it is drawn, and fix what is off.', at: now(), review: true }; await onThreads(ctx, page.id, (all) => { if (!caughtUp(threads, t, all)) return null; t.entries.push(e); return saveThreads(ctx, page.id, threads); }); }
  const url = clip(body.url, 400);
  return { stream: (async function* () { const streamed = new Map(); yield* tapEntries(engineStream(ctx, page.id, t, 'review', { kind: 'newpage', doc: { same: true, kind: 'newpage', threadId: t.id, pageId: page.id, url, space: ctx.space || '', ...relayOf(body) }, input: reviewInput(PAGE_LOOK, rv), target: { selector: 'main', html: '', css: '' } }), streamed);
    const fresh = [...streamed.values()].filter((e) => e.newPage || e.proposal?.block); yield { type: 'revised', page: fresh.some((e) => e.newPage), blocks: fresh.filter((e) => e.proposal?.block).map((e) => e.proposal.block.name) }; })() };
}
// A new page's draft changed by asking: its own conversation goes on with what it knew, the page as it is now and the creator's words; the page
// made again takes the place of the one before. What the request brings (files, links, blocks made since) is laid over what the run had
const PAGE_CHANGE = 'The creator asks for a change to the page you made. It is still a draft. Change only what the request asks for; everything else on the page stays word for word as it is, in its place. Then make_page with the whole page. A block made for this page is changed with make_block (the same name, the whole block); one made in Stardust before goes on the page as it was made. When you are done, say in one or two plain sentences what changed.';
async function newPageChange(ctx, page, body) {
  if (!ctx.engine || ctx.env?.SL_ENGINE === 'off') return err('A new page needs Stardust\'s engine, which is off on this server.', 409); const text = clip(body.text, 8000).trim(); if (!text) return err('Say what should change.');
  const threads = await loadThreads(ctx, page.id); const np = newPageIn(threads, body.threadId); if (!np) return err('That new page is not there any more.', 404); const { t, e: was } = np;
  if (!t.engine?.conv) return err('That page has no conversation to go on with.', 409); if (was.newPage.written) return err('That page is saved already.', 409); if (!t.engine.done && Date.now() - (Date.parse(t.engine.at || '') || 0) < 600e3) return err('That page is still being made: ask again when it is done.', 409);
  const refs = (Array.isArray(body.refs) ? body.refs : []).filter((x) => typeof x === 'string' && /^[a-z0-9_-]{4,60}$/i.test(x)).slice(0, 20);
  const roles = rolesOf(refs, body.refsAs, 'newpage'); const pk = refs.length ? await boardPack(ctx, body.board, refs, 20, roles, { textMax: FILE_TEXT }) : null; if (refs.length && !pk.refs.length) return err('Those attachments are no longer there.', 404);
  const url = clip(body.url, 400); const { path } = was.newPage;
  // (its pictures keep their numbers: the ones that come with this request are numbered after all that came before)
  const n0 = t.entries.reduce((n, e) => n + (e.author === 'designer' ? (e.refs || []).length : 0), 0); const images = [...(was.newPage.images || []), ...(pk?.refs || []).map((r, i) => (r.image && r.url ? { n: n0 + i + 1, label: clip(r.label, 80), url: r.url, ...(r.parts?.length ? { parts: r.parts.length } : {}) } : null)).filter(Boolean)];
  const more = materialOf({ intent: text, files: (pk?.refs || []).map((r) => ({ label: r.label, text: r.text, pdf: r.pdf, image: r.image, role: roles[r.id], left: r.left })) });
  const asked = { id: mkId('e'), author: 'designer', text, at: now(), ...(pk?.refs.length ? { refs: pk.refs.map((r) => ({ id: r.id, label: r.label, kind: r.kind, ...(r.thumb ? { thumb: r.thumb } : {}) })) } : {}) };
  await onThreads(ctx, page.id, (all) => { if (!caughtUp(threads, t, all)) return null; t.entries.push(asked); return saveThreads(ctx, page.id, threads); });
  const own = new Set(t.entries.map((e) => e.proposal?.block?.name).filter(Boolean)); let done; const job = new Promise((res) => { done = res; });
  return { job, stream: (async function* () { try { yield { type: 'asked', threadId: t.id, entry: asked };
    const ds = await designOf(ctx, sourceFor(ctx, url, ctx.ghToken)).catch((e) => ({ state: 'error', error: e.message })); const rec = await siteRecord(ctx.store, url).catch(() => null);
    const pb = await pageBlocksOf(ctx, body); const blockList = siteBlockList({ page: pb.blocks.filter((b) => !own.has(b)), components: ds.pack?.components, usage: rec?.usage, where: rec?.where, made: pb.made.filter((m) => !own.has(m.name)) });
    const doc = { same: true, kind: 'newpage', threadId: t.id, pageId: page.id, url, space: ctx.space || '', ...relayOf(body), path, images, blocks: blockList.filter((b) => !b.made).map((b) => b.name), made: pb.made.filter((m) => blockList.some((b) => b.made && b.name === m.name)), blockList, look: was.newPage.look || pageLookOf(body.look), brought: { ...more, links: [...more.links, ...materialOf({ intent: was.newPage.html }).links.map((l) => ({ ...l, had: true }))] }, ...packOf(ctx, ds) };
    const files = piInput((pk?.content || []).filter((b) => b.type === 'image' || b.type === 'text'));
    const input = [{ type: 'text', text: `${PAGE_CHANGE}\n\nThe creator's request:\n${text}\n\nThe page as it is now (${path}):\n${/<main>([\s\S]*)<\/main>/i.exec(was.newPage.html)?.[1] || was.newPage.html}` }, ...(Array.isArray(files) ? files : [])];
    const streamed = new Map(); yield* tapEntries(engineStream(ctx, page.id, t, text, { kind: 'newpage', doc, input, target: { selector: 'main', html: '', css: '' } }), streamed);
    const fresh = [...streamed.values()].filter((e) => e.newPage || e.proposal?.block); const made = fresh.findLast((e) => e.newPage)?.newPage || null;
    if (fresh.length) done(keepRun(ctx, page, url, { action: 'new-page', asked: text, scope: { path, from: pathOf(url) }, ref: { thread: t.id }, changes: [{ on: `page:${path}`, what: `the new page ${path} changed: ${clip(text, 200)}`, why: '', kind: 'page' }] }).catch((e) => console.error('[records]', e?.message || e)));
    yield { type: 'revised', page: !!made, blocks: fresh.filter((e) => e.proposal?.block).map((e) => e.proposal.block.name) };
    } finally { done(null); } })() };
}
// a new page's thread and its page as made last (a later one takes the place of the one before), else null
const newPageIn = (threads, threadId) => { const t = threads.find((x) => x.id === String(threadId || '') && x.newPage); const e = [...(t?.entries || [])].reverse().find((x) => x.newPage && !x.newPage.replacedBy); return e?.newPage?.html ? { t, e } : null; };
const newPageOf = async (ctx, pid, threadId) => newPageIn(await loadThreads(ctx, pid), threadId);
// the blocks a new page uses that its run made, each its last version, with the files a save writes (its module, CSS, contract, reference document)
const blockFiles = (pr) => ({ name: pr.block.name, title: pr.block.title || '', note: pr.block.note || '', js: pr.block.js || '', css: (pr.ops || []).filter((o) => o.op === 'style').map((o) => o.css).join('\n'), contract: pr.block.contract, md: pr.block.md });
const newPageBlocks = (t, e) => (e.newPage.blocks || []).map((name) => t.entries.filter((x) => x.proposal?.block?.name === name).at(-1)?.proposal).filter(Boolean).map(blockFiles);
// and the blocks it uses that another draft made (newPage.earlier): their code as the site's list of changes keeps it (the one shown, else the
// last), so a save writes it with the page; missing: the ones whose draft is gone, which the site's code does not have either
async function newPageEarlier(ctx, url, e) { const names = e.newPage.earlier || []; if (!names.length) return { blocks: [], missing: [] }; const list = await siteChanges(ctx, url).catch(() => []);
  const found = names.map((name) => { const cs = list.filter((c) => c.block?.name === name && Array.isArray(c.ops)); return cs.filter((c) => c.shown !== false).at(-1) || cs.at(-1) || null; });
  return { blocks: found.filter(Boolean).map((c) => ({ ...blockFiles(c), earlier: true })), missing: names.filter((_, i) => !found[i]) }; }
// A new page: a thread of the page it was started from holds the request (its words, its attachments) and the engine's run, which makes the
// blocks it needs and the document, a draft until the creator saves it; writing the document (DA, its images, the branch of its new
// blocks) is the save module's (pages/write)
async function newPage(ctx, page, body) {
  if (!ctx.engine || ctx.env?.SL_ENGINE === 'off') return err('A new page needs Stardust\'s engine, which is off on this server.', 409);
  const intent = clip(body.intent, 8000).trim(); if (!intent) return err('Say what the page is for.');
  const path = String(body.path || ''); if (!PAGE_PATH.test(path) || path.length > 200) return err('The page needs a path: lowercase words joined by hyphens, e.g. /about/our-team.');
  const refs = (Array.isArray(body.refs) ? body.refs : []).filter((x) => typeof x === 'string' && /^[a-z0-9_-]{4,60}$/i.test(x)).slice(0, 20);
  // (each file content or evidence: the creator's toggle, else content for a new page: attachments.mjs)
  // (a new page's files are its words: their text goes to the agent whole, as kept)
  const roles = rolesOf(refs, body.refsAs, 'newpage'); const pk = refs.length ? await boardPack(ctx, body.board, refs, 20, roles, { textMax: FILE_TEXT }) : null; if (refs.length && !pk.refs.length) return err('Those attachments are no longer there.', 404);
  // what the creator gave, for make_page's checks (newpage-checks.mjs): their files' text, the links their words and files give, what was cut
  const material = materialOf({ intent, files: (pk?.refs || []).map((r) => ({ label: r.label, text: r.text, pdf: r.pdf, image: r.image, role: roles[r.id], left: r.left })) });
  const at = now();
  const t = { id: mkId('t'), kind: 'designer', selector: 'main', offset: { x: 0.5, y: 0 }, label: 'New page', title: `New page ${path}`, createdAt: at, newPage: { path },
    entries: [{ id: mkId('e'), author: 'designer', text: intent, at, ...(pk?.refs.length ? { refs: pk.refs.map((r) => ({ id: r.id, label: r.label, kind: r.kind, ...(r.thumb ? { thumb: r.thumb } : {}) })) } : {}) }] };
  await onThreads(ctx, page.id, (list) => saveThreads(ctx, page.id, [...list, t]));
  const dsP = designOf(ctx, sourceFor(ctx, body.url, ctx.ghToken)).catch((e) => ({ state: 'error', error: e.message }));
  const images = (pk?.refs || []).map((r, i) => (r.image && r.url ? { n: i + 1, label: clip(r.label, 80), url: r.url, ...(r.parts?.length ? { parts: r.parts.length } : {}) } : null)).filter(Boolean); // (parts: a picture read in parts, a screenshot given as content)
  let done; const job = new Promise((res) => { done = res; }); // the run's record, after the stream
  return { job, stream: (async function* () { try { yield { type: 'thread', thread: t };
    // how many parts the page is likely to have (the material's headings), for the board's node to hold their places, and its pictures
    yield { type: 'outline', bands: outlineBands(material.text), images: images.map((im) => ({ n: im.n, url: im.url })) };
    const ds = await dsP; yield designEvent(ds);
    // the blocks the page may use, listed here and not by the dialog (which knows the page it was opened on): that page's, the design system's
    // components, the ones the site's pages use (the site's map) and the ones made in Stardust, each with what it holds and where it is used
    const pb = await pageBlocksOf(ctx, body); const rec = await siteRecord(ctx.store, clip(body.url, 400)).catch(() => null);
    const blockList = siteBlockList({ page: pb.blocks, components: ds.pack?.components, usage: rec?.usage, where: rec?.where, made: pb.made });
    const doc = { kind: 'newpage', threadId: t.id, pageId: page.id, url: clip(body.url, 400), space: ctx.space || '', ...relayOf(body), path, images, blocks: blockList.filter((b) => !b.made).map((b) => b.name), made: pb.made.filter((m) => blockList.some((b) => b.made && b.name === m.name)), blockList, look: pageLookOf(body.look), material, ...packOf(ctx, ds), target: { selector: 'main' } };
    // the creator's request is the run's intent (stated, chosen), kept with their memory; the brief: what the memory holds for a new page here
    const site = siteOf(doc.url, ctx.profiles); const it = intentOf({ id: intentId('newpage', page.id, t.id), says: intent, reach: 'page', where: { site: site || undefined, page: path }, rests: [], source: 'stated', status: 'chosen' });
    if (!it.error) { await memoryFor(ctx).saveIntent(page.id, it, { site }).catch((e) => console.error('[intents]', e?.message || e));
      await keepRecord(ctx, page, doc.url, { action: 'intent', step: 'chosen', intent: it.id, says: it.says, scope: { path, from: pathOf(doc.url) }, ref: { thread: t.id }, changes: [] }); }
    const brief = await memoryBrief(ctx, page, doc.url, { reach: 'page', newPage: true, path });
    const files = piInput((pk?.content || []).filter((b) => b.type === 'image' || b.type === 'text'));
    const usage = rec?.usage || null; const how = usage ? `\n\nHow this site writes its blocks (block (uses): its looks and how often); write each one with looks it uses, as read_block_examples shows:\n${usageText(usage)}` : '';
    const input = [{ type: 'text', text: `The creator's request for a new page at ${path}, started from the page ${new URL(doc.url).pathname}:\n\n${intent}${how}${brief ? `\n\n${brief}` : ''}` }, ...(Array.isArray(files) ? files : [])];
    const streamed = new Map(); yield* tapEntries(engineStream(ctx, page.id, t, intent, { kind: 'newpage', doc, input, target: { selector: 'main', html: '', css: '' } }), streamed);
    // the run's record: the page it made (a draft until saved) and the blocks it made for it, its words after the run (the response's job)
    const ft = (await loadThreads(ctx, page.id)).find((x) => x.id === t.id); const list = withStreamed(ft?.entries, streamed); const np = [...list].reverse().find((e) => e.newPage && !e.newPage.replacedBy)?.newPage;
    if (np) done(keepRun(ctx, page, doc.url, { action: 'new-page', asked: intent, intent: it.error ? undefined : it.id, scope: { path, from: pathOf(doc.url) }, ref: { thread: t.id },
      changes: [{ on: `page:${path}`, what: `the new page ${path}${np.title ? `, "${np.title}"` : ''}`, why: np.description || '', kind: 'page' }, ...runBlocks(list).filter((b) => (np.blocks || []).includes(b.name)).map(blockChange)] }).catch((e) => console.error('[records]', e?.message || e)));
    } finally { done(null); } })() };
}
// the site's blocks the overlay knows, and the ones made in Stardust (their sample content), for a page request that may place one
// Before a variants run: what it cannot do without (each missing thing, said plainly; none: []). The page's own sections; its blocks as the
// page draws them (a look is written on that markup: with none of them, every look would be written blind); the site's design system when it
// has one that could not be read and the creator asked for it to be required (a site with none is no stop).
const NOT_DRAWN = new Set(['header', 'footer', 'metadata', 'section-metadata', 'fragment', 'modal']);
// a design system that could not be read for want of the creator's GitHub token (no-source) is said at the run's start and is no stop,
// unless the creator asked for it to be required
export const DESIGN_UNREAD = "The site's design system could not be read: no GitHub token was given. Add one in the extension's options (GitHub), or upload design/. These variants are made without it.";
export function preflight({ own, rendered, blocks, design, requireDesign = false }) { const out = [];
  if (!own?.length) out.push("the page's own content could not be read");
  const page = (blocks || []).filter((b) => !NOT_DRAWN.has(b)); if (page.length && !(rendered || []).some((r) => page.includes(r.block))) out.push(`the page's blocks as it draws them did not reach Stardust (none of ${page.slice(0, 6).join(', ')})`);
  // (a design system that could not be read is no stop of its own: the run goes on without it, or with what Stardust read before, and says
  // so: designNote. Only a creator who asked for it to be required is stopped, and told what was checked)
  if (design?.state === 'error' && requireDesign) out.push(`the site's design system could not be read, and you asked for it (${clip(designNote(design) || design.error || 'an error', 300)})`);
  if (design?.state === 'no-source' && requireDesign) out.push("the site's design system could not be read without a GitHub token (the extension's options, GitHub), and you asked for it");
  return out; }
const pageBlocks = (body) => { const names = [...new Set((Array.isArray(body.blocks) ? body.blocks : []).filter((b) => typeof b === 'string' && /^[a-z0-9-]{1,60}$/.test(b)))].slice(0, 200);
  const made = (Array.isArray(body.made) ? body.made : []).filter((m) => typeof m?.name === 'string' && BLOCK_NAME.test(m.name)).slice(0, 12).map((m) => ({ name: m.name, title: clip(m.title || m.name, 80), sample: clip(m.sample, 12000) }));
  return { blocks: names, made }; };
// the same, with every block made in Stardust on this site as its record keeps it (a request can leave from a page that has not read that
// record yet: what the browser sends is no full list). The record's version is the last one shown; the twins of a variant are not blocks of their own
async function pageBlocksOf(ctx, body) { const pb = pageBlocks(body); const all = new Map(pb.made.map((m) => [m.name, m]));
  for (const c of await siteChanges(ctx, clip(body.url, 400)).catch(() => [])) { const b = c.block; if (typeof b?.name !== 'string' || !BLOCK_NAME.test(b.name) || b.twin || c.shown === false) continue; all.delete(b.name); all.set(b.name, { name: b.name, title: clip(b.title || b.name, 80), sample: clip(b.sample, 12000) }); }
  return { ...pb, made: [...all.values()].slice(-12) }; }
// A look at what was made (the overlay's pictures of its frames, and what it measured on them): up to 18 JPEG pictures and 20 findings
const reviewOf = (r) => { if (!r || typeof r !== 'object') return null; const images = (Array.isArray(r.images) ? r.images : []).filter((x) => typeof x?.data === 'string' && x.data.length < 900000 && /^[A-Za-z0-9+/=]+$/.test(x.data)).slice(0, 18)
  .map((x) => ({ data: x.data, label: clip(x.label, 160) })); const findings = (Array.isArray(r.findings) ? r.findings : []).map((f) => clip(f, 600)).filter(Boolean).slice(0, 20); const sizes = (Array.isArray(r.sizes) ? r.sizes : []).map((f) => clip(f, 700)).filter(Boolean).slice(0, 12); return images.length || findings.length ? { images, findings, ...(sizes.length ? { sizes } : {}), ...(r.brief === true ? { brief: true } : {}) } : null; };
// (review.brief: the interface shows these words in the card, after the names of what was mended)
const REVIEW_BRIEF = ' Say it in one or two short sentences, 25 words in all: what was wrong and what it is now, in plain words, by the names a person sees, never a class or an id; no list, and nothing about checking again: that is done after you. What the request asks for and the result does not have is said besides, in one more sentence that begins "Not done:" and gives the way to it ("Not done: the rates in plain words. A look keeps the block\'s words: ask for a new block for that."); said again when you said it before and it still holds; no such sentence when nothing is missing.';
const REVIEW_ASK = 'Look at what you made, as it is drawn (the pictures), and at what was measured on it. First take the request apart: each thing it asks for, one by one (what comes first, what is largest, what is left out, the main step, the words, the size), and find it in the picture. One that is missing or only half there is off. If something is off (such a part of the request, a block written or laid out unlike the site, text hard to read, an element out of line, something missing or broken), fix it now with the same tool, once; if it is right, say so in one sentence. Say what you fixed and why.';
// Pi's input for a request that comes with a review: the words, what was measured, then each picture with its label
const reviewInput = (text, review) => [{ type: 'text', text: `${text}\n\n${REVIEW_ASK}${review.brief ? REVIEW_BRIEF : ''}${review.findings.length ? `\n\nMeasured on the drawn result:\n- ${review.findings.join('\n- ')}` : ''}${review.sizes ? `\n\nIts sizes beside the page's (the page → the draft; what is not named is the page's own). Hold every word that promises a size to these numbers (larger, wider, half the width, one line), in its intent and in its changes. One that is not so is made so, clearly and not by a pixel or two, or the draft is written again with words that are true:\n- ${review.sizes.join('\n- ')}` : ''}` }, ...review.images.flatMap((im) => [{ type: 'text', text: im.label || 'As drawn:' }, { type: 'image', data: im.data, mimeType: 'image/jpeg' }])];
// the one-call request's content (text, and the screenshot as Anthropic's image block) as Pi's input
const piInput = (u) => (typeof u === 'string' ? u : (u || []).map((b) => (b.type === 'image' ? { type: 'image', data: b.source?.data || '', mimeType: b.source?.media_type || 'image/jpeg' } : { type: 'text', text: String(b.text || '') })));
// the host starts again: the runs it left open settle as they finish
export async function engineResume(store, env, engine, { runs = store, db = env?.SL_MEMORY?.prepare ? env.SL_MEMORY : null } = {}) {
  forgetQueued(store, engine).then((n) => { if (n) console.log(`[engine] ${n} conversation${n === 1 ? '' : 's'} of people who deleted everything of theirs, deleted`); }, (e) => console.error('[engine] forget', e?.message || e));
  for (const r of (await runs.get('engine:runs')) || []) if (r.sub != null) engineSettle({ store, env, space: r.space || '', runs, db }, engine, r).catch((e) => console.error('[engine] settle', e?.message || e)); }

// A new look from the answer: its class (the model's <look class>, else the request's title as a class), never the block's name, a look it has
// or the classes it starts from (a clash takes -2, -3…, in the CSS too); its CSS only: a look is the block's stylesheet, and words, images and
// scripts belong to each page
// the changes of a look that stand, in the page's threads: neither switched off nor replaced, the oldest first
const liveLook = (threads, block, cls) => threads.flatMap((t) => t.entries).filter((e) => e.proposal?.reach?.look?.class === cls && e.proposal.reach.block === block && !e.proposal.replacedBy && e.proposal.shown !== false)
  .sort((a, b) => String(a.at).localeCompare(String(b.at)));
function newLook(reach, patch, look, title, looks) {
  const ops = (Array.isArray(patch.ops) ? patch.ops : []).filter((o) => o?.op === 'style' && typeof o.css === 'string'); if (!ops.length) return { error: 'A new look is CSS, and this answer had none.' };
  const kebab = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+/, '').slice(0, 32).replace(/-+$/, '');
  const named = typeof look?.class === 'string' && LOOK.test(look.class) && look.class.length <= 40 ? look.class : ''; const base = named || kebab(title) || 'new-look';
  const taken = new Set([reach.block, ...looks, ...(reach.classes || [])]); let cls = base; for (let k = 2; taken.has(cls); k += 1) cls = `${base}-${k}`;
  const re = named && named !== cls ? new RegExp(`\\.${named.replace(/-/g, '\\-')}(?![\\w-])`, 'g') : null;
  const lk = { class: cls, note: clip(look?.note || title || '', 240), from: (reach.classes || []).filter((c) => c !== cls) };
  return { ops: re ? ops.map((o) => ({ ...o, css: o.css.replace(re, `.${cls}`) })) : ops, look: { ...lk, reach: { level: 'variant', block: reach.block, classes: [cls], look: lk } } }; }
// a change's reach as the site's list keeps it
const siteReach = (r) => ({ level: r.level, block: r.block, ...(r.classes ? { classes: r.classes } : {}), ...(r.look ? { look: r.look } : {}) });
const siteKeys = (ctx, url) => { const e = edsOf(url); let base, ref = ''; if (e) { base = `${e.org}/${e.site}`; if (e.ref !== 'main') ref = `@${e.ref}`; } else { try { base = new URL(url).hostname; } catch { return null; } }
  const k = (b) => `sitechanges:${ctx.space ? `${b}:${ctx.space}` : b}`; return { own: k(base + ref), all: ref ? [k(base), k(base + ref)] : [k(base)] }; };
async function siteChanges(ctx, url) { const ks = siteKeys(ctx, url); if (!ks) return []; const lists = await Promise.all(ks.all.map((k) => ctx.store.get(k).then((v) => (Array.isArray(v) ? v : [])))); return lists.flat().sort((a, b) => String(a.at).localeCompare(String(b.at))); }
// a revision keeps the lineage its element was first made with (asked from the element itself, it would name itself)
const keepFrom = (threads, node, f) => { const was = threads.flatMap((x) => x.entries).find((x) => x.node === node && 'from' in x); return was ? was.from : f === node ? null : f; };
const elementsKey = (ctx, url) => siteKeys(ctx, url)?.all[0].replace(/^sitechanges:/, 'elements:') || null;
async function siteEdit(ctx, url, fn) { const ks = siteKeys(ctx, url); if (!ks) return; const list = (await ctx.store.get(ks.own)) || []; const next = fn(Array.isArray(list) ? list : []); if (next) await ctx.store.put(ks.own, next.slice(-400)); }

async function loadCandidate(ctx, page, candId) {
  const { candidates } = await pageData(ctx, page); const c = candidates.find((x) => x.id === candId); if (!c) return null;
  const [patch, reading] = await Promise.all([ctx.assets.json(`${c.dir}patch.json`), ctx.assets.json(`${c.dir}reading.json`).catch(() => null)]);
  return { ...c, ...patch, reading };
}
function candidateImpact(c, audience, device) {
  const p = c.reading?.predicted?.[audience]?.[device]; if (!p) return words(c.reading?.statement || 'No reading for this candidate.');
  const parts = [];
  if (p.reach != null && p.wasCtaReach != null) parts.push(`Seen by ${pct(p.reach)} instead of ${pct(p.wasCtaReach)}.`);
  if (p.clickGivenSeenFirstScreen) parts.push(`About 1 in ${Math.round(1 / p.clickGivenSeenFirstScreen)} who see it click.`);
  if (c.reading?.abstain) parts.push('No precedent for the behaviour itself: measure it.');
  return words(parts.join(' '), 30);
}

// a version's name, from what its changes did (the notes Stardust and the tools wrote): 2–5 words, else "Version N"
async function versionName(ctx, pid, patches, views) { const n = `Version ${views.filter((x) => x.kind !== 'unsaved').length + 1}`; if (!ctx.llm || !patches.length) return n;
  const threads = await loadThreads(ctx, pid); const notes = patches.map((x) => { for (const t of threads) for (const e of t.entries) if (e.proposal?.id === x.id) return e.proposal.note || e.text; return null; }).filter(Boolean).slice(0, 20);
  if (!notes.length) return n;
  try { const r = await ctx.llm.messages.create({ ...params(ctx, 'stardust.board.read'), system: 'A designer saves a version of a web page. Name it from its changes, the way a designer would label it: 2–5 words, plain, no quotes (e.g. Warmer hero, tighter cards). Answer only the name.', messages: [{ role: 'user', content: notes.map((x) => `- ${clip(x, 200)}`).join('\n') }] });
    const out = (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim().replace(/^["'“]|["'”.]$/g, ''); return clip(out, 60) || n; } catch { return n; } }

export function createHandler({ auth = anonymous(), modules = [], profiles } = {}) {
  const known = profilesOf(profiles);
  const provided = new Set(modules.flatMap((m) => m.features || [])); const promptSetup = modules.map((m) => m.promptSetup).find((x) => typeof x === 'string' && x.trim()) || null;
  const named = (list) => String(list || '').split(',').map((x) => x.trim()).filter(Boolean);
  // what identify answers as `off`: the names in SL_OFF, the optional features no module brings, the not-ready tools SL_ON does not name
  const offFor = (ctx) => { const on = new Set(named(ctx.env?.SL_ON)); return [...new Set([...named(ctx.env?.SL_OFF), ...OPTIONAL.filter((f) => !provided.has(f)), ...UNREADY.filter((f) => !on.has(f))])]; };
  const authConfig = (ctx) => (typeof auth.config === 'function' ? auth.config(ctx) : auth.config) || { required: false, signIn: null };
  // a limit met where the model is reached, on a route that did not ask first (model-usage.mjs), answers as that limit
  return async function handle(req, ctx) { let r; const held = {}; try { r = await handleNow(req, ctx, held); } catch (e) { ctx.usage?.release(); if (e instanceof LimitError) return err(e.message, e.status); throw e; } finally { held.end?.(); }
    // what the request held against the model's caps is given back when its work has ended: now, or when its stream (and the job behind it) has
    if (r?.stream && ctx.usage) { const inner = r.stream; const end = () => Promise.resolve(r.job).catch(() => {}).then(() => ctx.usage.release());
      r = { ...r, stream: (async function* () { try { yield* inner; } finally { end(); } })() }; } else ctx.usage?.release();
    // a passcode that was tried and refused is one failed attempt of its caller's address; an address with too many is told so (attempts.mjs)
    const tried = ctx.codeAttempt; if (tried && r?.status === 401 && r.body?.error === 'passcode') { if (tried.locked) return { status: 429, body: { error: tried.locked.error, code: tried.locked.code, retryAt: tried.locked.retryAt } }; await tried.at.failed(); }
    return r; };
  async function handleNow(req, ctx, held) {
  const { method, route, body = {}, query = {} } = req; ctx.profiles = known;
  // what a request names (its page, its space, its board) is text, and the same in its body and its address: read one way by every route (query.mjs)
  { const no = namesOnce(body, query); if (no) return err(no); }
  // what a run is asked with is text, in the one field its route reads (acts.mjs): a list or a number there is not read as words
  if (Object.hasOwn(WORDS_IN, route) && body[WORDS_IN[route]] != null && typeof body[WORDS_IN[route]] !== 'string') return err('What is asked for is text.');
  if (route === 'auth/config') return ok(authConfig(ctx));
  // the auth's own routes (a sign-in trading a token for a session, who am I, sign out)
  // (a sign-in that fails is an attempt of its caller's address: after ten in ten minutes the next are refused unread, attempts.mjs)
  if (auth.route) { const signIn = route === 'auth/session' && method === 'POST' ? attemptsOf(ctx, req, 'sign-in', { limit: 10 }) : null; const no = signIn ? await signIn.blocked() : null; if (no) return { status: no.status, body: { error: no.error, code: no.code, retryAt: no.retryAt } };
    const r = await auth.route(req, ctx); if (r) { if (signIn && (r.status === 401 || r.status === 403)) await signIn.failed(); return r; } }
  const found = await auth.user(ctx, req); const kind = typeof found;
  const refusal = found instanceof Error || ((kind === 'object' && found !== null) || kind === 'function') && Object.hasOwn(found, 'error')
    ? { error: typeof found.error === 'string' && found.error ? found.error : auth.message || 'Sign in to use Stardust.',
      status: Number.isInteger(found.status) && found.status >= 400 && found.status <= 599 ? found.status : 401 } : null;
  // the image store (attachments, an image dropped on a picture): POST image { hash, data } → { url }; GET img/<hash>.<ext> → the image
  const im = IMG.exec(route); if (im) { const v = await ctx.store.get(`img:${im[1]}`); return v ? { status: 200, raw: { type: v.type, data: v.data, immutable: true } } : err('no such image', 404); }
  const opened = OPEN.has(route) || auth.open?.(route) || modules.some((m) => m.open?.(route));
  // (identify's refusal says what is off too: a signed-out page learns there that the server keeps the new interface off)
  const refused = (message, status) => (route === 'identify' ? { status, body: { error: message, off: offFor(ctx) } } : err(message, status));
  if (!opened && refusal) return refused(refusal.error, refusal.status);
  let user = refusal ? null : found;
  if (!user && !opened) return refused(auth.message || 'Sign in to use Stardust.', 401);
  // a session holds no token (auth-ims.mjs): the person's own, when this request brings it for what it does as them, is theirs for this request only
  // (and of an IMS client the deployment takes, where it lists them: the auth's list, else the environment's)
  { const t = requestToken(user, req.adobeToken, auth.clients?.(ctx) ?? ctx.env?.[IMS_CLIENTS]); if (t?.error) return { status: t.status, body: { error: t.error, code: t.code } }; if (t) user = { ...user, token: t.token }; }
  ctx.user = user; ctx.ghToken = typeof req.ghToken === 'string' && /^[A-Za-z0-9_]{20,255}$/.test(req.ghToken) ? req.ghToken : null; // this request's only, never kept
  const url = body.url || query.url; const page = url ? pageFor(url, body.title, known) : null; const pid = page?.id; const spaceRaw = body.space || query.space || ''; ctx.space = /^[a-z0-9_-]{4,40}$/i.test(spaceRaw) ? spaceRaw : '';
  // Who sees what this request reads and keeps (site-access.mjs): shared with the people who can read the site only for a session's person
  // on an Edge Delivery page with a yes of the site's content store still holding; otherwise the person's own: the store is then a view
  // that keeps every key of a site's data as theirs, and what a database keeps per site is keyed as theirs (ctx.siteKey)
  ctx.memory = null; ctx.store = unscoped(ctx.store);
  // whose that space is (site-access.mjs spaceFor): where there are people, the person's who first used it, known before anything is read
  // or kept. For anyone else the space is one of their own behind the same name (<name>:<their own id>): its keys, the page's turn and what
  // a run keeps of it are theirs alone. With no people a space is the request's, as it names it
  const person = personOf(user); let ownSpace = true; if (ctx.space && person) { const named = ctx.space; ctx.space = await spaceFor(ctx, { space: named, person, claimed: ctx.db ? async (s) => (await spaceOwner(ctx.db, person, s)) === ownerOf(person, '') : null }); ownSpace = ctx.space === named; }
  ctx.reach = await reachFor(ctx, { user, url, page, person, access: (k) => memoryFor(ctx).access(k) });
  if (!ctx.reach.shared && ctx.reach.me) { let theirs = []; // (their other browsers' spaces, as the memory's database has them claimed: their keys are theirs too)
    if (ctx.db) { try { theirs = ((await ctx.db.prepare('SELECT space FROM spaces WHERE owner = ? LIMIT 50').bind(ownerOf(personOf(user), '')).all())?.results || []).map((r) => r.space); } catch {} }
    ctx.store = personalStore(ctx.store, { me: ctx.reach.me, space: ctx.space, spaces: theirs }); ctx.memory = null; } // (the memory, made again over the person's own store)
  // (in the site's shared reach, the person's own store stays at hand for one thing: the design system they uploaded themselves before their
  // access was proven, read by their own requests where the site has none shared; design.mjs sourceFor)
  else if (ctx.reach.shared && ctx.reach.me) ctx.ownStore = personalStore(ctx.store, { me: ctx.reach.me, space: ctx.space });
  ctx.siteKey = (k) => reachSiteKey(ctx.reach, k);
  // the memory is this request's person's (memorydb.mjs): a browser's space goes to the first person who signs in on it, as soon as they do
  if (ctx.db && user && user.via !== 'anonymous' && ctx.space) memoryFor(ctx).ready.catch((e) => console.error('[memory]', e?.message || e));
  const needPage = () => (page ? null : err('Stardust does not know this page yet.', 404));
  // how long things are kept (retention.mjs): what this request writes of a site behind a login is kept for its time, uploads for theirs;
  // what a database holds past its time is looked for once an hour
  ctx.keep = keepFor(ctx.env); if (url) ctx.store = storeFor(ctx, url); sweepSoon(ctx);
  // this request's use of the model (model-usage.mjs): every call it makes is kept as this person's; a route that starts model work asks
  // first whether the person's hour and the server's day still have room, and is refused before the model is called when they do not
  { let site = null; if (url) { try { site = siteOf(url, known) || new URL(url).hostname; } catch {} } ctx.usage = usageFor(ctx, { route, body, site }); ctx.llm = ctx.usage.metered(ctx.llm);
    // (a route that starts model work is counted by its name, whatever the method it is asked by)
    if (MAIN_ROUTES.has(route)) { const no = await ctx.usage.admit('main'); if (no) return { status: no.status, body: { error: no.error, code: no.code, retryAt: no.retryAt } }; } }
  // what this server switches off for its users (SL_OFF, e.g. 'eds,figma' on a reviewer environment without the local setup; 'versions' hides Save / Save as new in Versions; 'direct' the redesign run): the overlay hides those tools
  const off = offFor(ctx);
  // the overlay's add-on scripts the modules bring, for the features that are on
  const addons = [...new Set(modules.filter((m) => !(m.features || []).some((f) => off.includes(f))).flatMap((m) => m.overlay || []))];
  // a seeded inspiration board (SL_BOARD_SEED: a board id in the store): a space that has no board yet sees that board, and its references resolve from there
  if (ctx.env?.SL_BOARD_SEED && ctx.store && !ctx.store.seeded) { const seed = ctx.env.SL_BOARD_SEED, base = ctx.store;
    ctx.store = { ...base, seeded: true, get: async (k) => { const v = await base.get(k); if (v != null || !/^(board|ref):/.test(k)) return v; return base.get(k.replace(/^(board|ref):[^:]+/, `$1:${seed}`)); } }; }
  // the inspiration board follows the designer across sites (the extension's board id), else this browser's space
  // (with neither, or in a space that is someone else's, where there are people: the person's own, never one board for everybody; a board
  // named by the space's own name, as the overlay names it without the extension, is that space's and follows it)
  const boardNamed = /^[a-z0-9_-]{4,40}$/i.test(body.board || query.board || '') ? (body.board || query.board) : '';
  // (and a board named by a space that someone else has, whatever space comes with it, is not this person's: theirs is their own. An id
  // of the extension's own making, bd_…, is no space's name and is taken as it is named)
  let boardOk = !!boardNamed && (ownSpace || boardNamed !== spaceRaw);
  if (boardOk && person && boardNamed !== spaceRaw && !/^bd_[0-9a-f]{12}$/.test(boardNamed)) boardOk = !(await spaceOthers(ctx, { space: boardNamed, person, taken: ctx.db ? async (s) => { const o = await spaceHolder(ctx.db, s); return !!o && o !== ownerOf(person, ''); } : null }));
  const board = (boardOk ? boardNamed : '') || (ownSpace ? ctx.space : '') || ctx.reach.me || '';
  // The server's passcode (SL_CODE; SL_CODE_NEXT is accepted too while it is being changed): compared once per request, in constant time. A
  // value that was tried is an attempt of its caller's address (attempts.mjs): refused unread when that address failed too often
  const codes = [ctx.env?.SL_CODE, ctx.env?.SL_CODE_NEXT].filter((c) => typeof c === 'string' && c); let codeOk = !ctx.env?.SL_CODE;
  if (!codeOk && typeof body.code === 'string' && body.code) { const at = attemptsOf(ctx, req, 'passcode'); const locked = await at.blocked(); if (!locked) codeOk = await anySecret(body.code.slice(0, 400), codes); ctx.codeAttempt = { at, locked }; } else ctx.codeAttempt = null;
  const gatedNow = () => !codeOk;

  // a route that changes a comment of the page waits for its turn, held until the request is answered (pageTurn); a module names its own (comments)
  if (method !== 'GET' && pid && (TURNS.has(route) || modules.some((m) => m.comments?.includes(route)))) held.end = await turnOf(pageTurn(ctx.space, pid));

  // routes of the modules this server was made with (createHandler({ modules })): Refine in Figma (packages/figma), and a deployment's own (Save to EDS, Express…)
  { const kit = { req, route, method, body, query, ctx, user, url, page, pid, board, off, needPage, gatedNow, ok, err, clip, mkId, now, loadThreads, saveThreads, loadViews, saveViews, sp, cleanOps, addonOps, heldParts, markupFinding, scopeOps, reachOf, siteEdit };
    for (const m of modules) { if (!m.route) continue; const r = await m.route(kit); if (r) return r; } }
  // edit on the page (EDIT.md): a stretch of the designer's own edits as one entry, the net change updated in place (lines), kept as a proposal
  // with the designer's ids (the live patch on the page is the proposal); no ops left means the stretch undid itself: the entry goes.
  // A block or site reach puts the change in the site's list as a Stardust change would (siteEdit), and takes it out again when it goes
  if (route === 'edit/keep') { const bad = needPage(); if (bad) return bad; if (gatedNow()) return err('passcode', 401); const threads = await loadThreads(ctx, pid); const t = threads.find((x) => x.id === body.threadId); if (!t) return err('no such thread', 404);
    const eid = String(body.entryId || ''), prid = String(body.proposalId || ''); if (!/^ed[a-z0-9]{4,24}$/.test(eid) || !/^pe[a-z0-9]{4,24}$/.test(prid)) return err('the edit needs its ids');
    const lines = (Array.isArray(body.lines) ? body.lines : []).map((l) => clip(l, 160)).slice(0, 40); const held = t.entries.find((x) => x.id === eid)?.proposal?.ops; const reach = reachOf(body.reach); const cl = keptOps(ctx, req, body.ops, held, !!reach); if (cl.error) return err(cl.error, 400); const ops = scopeOps(cl.ops, reach);
    const site = (add) => siteEdit(ctx, body.url, (l) => [...l.filter((c) => c.proposalId !== prid), ...add]);
    if (!ops.length) { t.entries = t.entries.filter((x) => x.id !== eid); await saveThreads(ctx, pid, threads); await site([]); await keepSignals(ctx, `edit:${eid}:`, []); return ok({ thread: t, entry: null }); }
    let e = t.entries.find((x) => x.id === eid); if (!e) { e = { id: eid, author: 'designer', at: now() }; t.entries.push(e); }
    e.text = lines.join('\n') || 'Edited on the page'; e.updatedAt = now(); e.edit = { lines, edits: Math.max(1, Number(body.edits) || lines.length), live: !!body.live };
    e.proposal = { id: prid, ops, note: `Edited on the page: ${lines.slice(0, 3).join('; ')}`, kind: 'edit', shown: e.proposal?.shown ?? true, ...(reach ? { reach } : {}) };
    await saveThreads(ctx, pid, threads);
    await site(reach ? [{ proposalId: prid, threadId: t.id, page: pid, pageUrl: clip(body.url, 400), ...siteReach(reach), ops, note: e.proposal.note, shown: e.proposal.shown, at: now() }] : []);
    // the person's own edit says something of their taste (taste.mjs): each property's before and after, in the edited part's block
    await keepSignals(ctx, `edit:${eid}:`, signalsOf({ traits: traitsOfLines(lines), source: 'edit', ref: eid, block: t.block || reach?.block || null, site: siteOf(url, ctx.profiles), page: pid }));
    return ok({ thread: t, entry: e }); }
  // tuners (TUNERS.md): the designer tuned a change by hand. The proposal's ops are replaced in place (the first tuning keeps Stardust's ops as
  // `base`), the tuner set keeps its values, the entry its "tuned" lines; never a new entry. A tuners-only answer gets its proposal here, with the
  // overlay's id (pt…), the first time a tuner moves. A block or site reach updates the site's list as the reply did.
  if (route === 'proposal/tune') { const bad = needPage(); if (bad) return bad; if (gatedNow()) return err('passcode', 401); const threads = await loadThreads(ctx, pid); const t = threads.find((x) => x.id === body.threadId); if (!t) return err('no such thread', 404);
    const e = t.entries.find((x) => x.id === body.entryId); if (!e || (!e.tuners && e.author !== 'stardust')) return err('no tuners on this entry', 404); const tuners = tunerList(body.tuners, TUNERS_KEPT, [], cleanHtml, true, body.sayLost === true); // a Stardust entry may take a set made on the page (words, an image)
    // (learn: what the hand did says something of the person's taste, as an edit on the page does (edit/keep): each tuner that left its start
    // value, the entry's signals replaced at every keep, so a value put back takes its signal back)
    const site = siteOf(url, ctx.profiles); const learn = (list) => (body.learn === true ? keepSignals(ctx, `edit:${e.id}:`, signalsOf({ traits: list.filter((x) => !x.off && x.value != null && x.from != null && x.value !== x.from).flatMap((x) => traitsOfChange(x.property, x.from, x.value)), source: 'edit', ref: e.id, block: t.block || e.proposal?.reach?.block || null, site, page: pid })) : null);
    // (sayLost: words or a picture the set lost, an answer that says so, or the page would show what nobody kept)
    if (body.sayLost === true && (Array.isArray(body.tuners) ? body.tuners : []).some((x) => (x?.kind === 'text' || x?.kind === 'image') && x.value != null && x.value !== x.from && !tuners.some((y) => y.kind === x.kind && y.selector === String(x.selector || '').trim()))) return err('these words hold what cannot be kept');
    if (!tuners.length) { delete e.tuners; delete e.tuned; e.updatedAt = now(); await saveThreads(ctx, pid, threads); await learn([]); return ok({ thread: t, entry: e }); } // a set retired (its change was replaced)
    e.tuners = tuners; e.tuned = (Array.isArray(body.tuned) ? body.tuned : []).map((l) => clip(l, 120)).slice(0, TUNERS_KEPT); e.updatedAt = now();
    if (Array.isArray(body.ops)) { let pr = e.proposal || (e.tunes ? t.entries.map((x) => x.proposal).find((p) => p?.id === e.tunes) : null) || null; let fresh = false; const cl = keptOps(ctx, req, body.ops, [...(pr?.base || []), ...(pr?.ops || [])], !!(pr?.reach || reachOf(body.reach))); if (cl.error) return err(cl.error, 400); const ops = scopeOps(cl.ops, pr?.reach || reachOf(body.reach));
      if (!pr) { const id = String(body.proposalId || ''); if (!/^pt[a-z0-9]{4,24}$/.test(id)) return err('the tuned change needs its id'); const reach = reachOf(body.reach); pr = e.proposal = { id, ops, base: [], note: 'Tuned by hand', kind: 'tuned', shown: true, ...(reach ? { reach } : {}) }; fresh = true; }
      else { if (!pr.base) pr.base = pr.ops; pr.ops = ops; } // Stardust's ops are the server's own: the first tuning keeps them as the base
      pr.tuned = e.tuned.length > 0; if (pr.tuned && !/ · tuned$/.test(pr.note || '')) pr.note = `${pr.note || 'Change'} · tuned`; else if (!pr.tuned) pr.note = String(pr.note || '').replace(/ · tuned$/, '');
      if (pr.reach) await siteEdit(ctx, body.url, (l) => (fresh || !l.some((c) => c.proposalId === pr.id) ? [...l.filter((c) => c.proposalId !== pr.id), { proposalId: pr.id, threadId: t.id, page: pid, pageUrl: clip(body.url, 400), ...siteReach(pr.reach), ops, note: pr.note, shown: pr.shown !== false, at: now() }] : l.map((c) => (c.proposalId === pr.id ? { ...c, ops, note: pr.note } : c)))); }
    await saveThreads(ctx, pid, threads); await learn(tuners); if (body.learn === true && Array.isArray(body.ops)) await noteHand(ctx, page, url); return ok({ thread: t, entry: e }); }
  // what a change did in values, measured by the page before and after it was applied (the server cannot know what a value was): kept on the
  // change's entry, so a reload shows the same lines. An empty list takes them off. Plain text: the card writes it as text
  if (route === 'proposal/values') { const bad = needPage(); if (bad) return bad; if (gatedNow()) return err('passcode', 401); const values = valuesOf(body.values); if (values.error) return err(values.error);
    const threads = await loadThreads(ctx, pid); const e = threads.find((x) => x.id === body.threadId)?.entries.find((x) => x.id === body.entryId); if (!e || e.author !== 'stardust' || !e.proposal || e.proposal.id !== body.proposalId) return err('no such change on this entry', 404);
    if (values.list.length) e.values = values.list; else delete e.values; await saveThreads(ctx, pid, threads); return ok({ entry: e }); }
  // the model the designer picked for Stardust (the extension's Model option): models.mjs takes it where the task allows a pick
  ctx.model = typeof body.model === 'string' ? body.model : typeof query.model === 'string' ? query.model : '';
  ctx.effort = typeof body.effort === 'string' ? body.effort : typeof query.effort === 'string' ? query.effort : '';
  if (route === 'models') return ok({ live: !!ctx.llm, ...modelTable(ctx) });
  if (route === 'image' && method === 'POST') { if (gatedNow()) return err('passcode', 401); const hash = String(body.hash || ''); if (!/^[a-f0-9]{16,64}$/.test(hash) || typeof body.data !== 'string' || body.data.length > 20e6) return err('the image needs a hash and data');
    let head = ''; try { head = atob(body.data.slice(0, 24)); } catch { return err('not an image'); } let ext = head.charCodeAt(0) === 0x89 ? 'png' : head.charCodeAt(0) === 0xff ? 'jpg' : head.startsWith('GIF8') ? 'gif' : head.slice(8, 12) === 'WEBP' ? 'webp' : null;
    // (an SVG: kept as a drawing only, what could run in it taken out; a new page keeps it as SVG when it is saved)
    if (!ext) { const max = ctx.usage.limits.svgMax; if (max && b64Bytes(body.data) > max) return err(`the SVG is too large (at most ${Math.round(max / 1024)} KB)`); // (before it is read: cleaning takes time that grows fast with its size)
      const svg = svgOnly(body.data); if (!svg) return err('not an image'); body.data = svg; ext = 'svg'; }
    { const no = await ctx.usage.upload(`img:${hash}`, b64Bytes(body.data), 'image'); if (no) return { status: no.status, body: { error: no.error, code: no.code } }; }
    await ctx.store.put(`img:${hash}`, { type: IMG_TYPES[ext], data: body.data }, { ttl: ctx.keep.upload }); return ok({ url: `${ctx.origin || ''}/api/img/${hash}.${ext}` }); } // (kept 30 days from when it was last given) // which model does which task, as it runs now: providers, models, tasks
  if (route === 'board') return ok({ board: await boardList(ctx, board) });
  if (route === 'board/entry') return ok({ entry: await boardEntry(ctx, board, String(body.id || '')) });
  if (route === 'board/save') { if (gatedNow()) return err('passcode', 401);
    // a file attached to a message is an upload of the person's: its size and their total are bounded (model-usage.mjs). Their account names
    // it with the board it is kept on, as the store does (ref:<board>:<id>), so that it is found when they delete everything (retention.mjs)
    if (body.ref?.attach) { const r = body.ref; const bytes = ['image', 'pdf', 'thumb'].reduce((n, k) => n + b64Bytes(r[k]), 0) + (typeof r.text === 'string' ? r.text.length : 0);
      if (!/^r_[a-z0-9]{8,24}$/.test(r.id || '')) r.id = mkId('r'); const no = await ctx.usage.upload(`ref:${board || 'shared'}:${r.id}`, bytes, 'attachment'); if (no) return { status: no.status, body: { error: no.error, code: no.code } }; }
    try { const entry = await boardSave(ctx, board, body.ref || {}); return ok({ entry, board: await boardList(ctx, board) }); } catch (e) { return err(e.message); } }
  if (route === 'board/locate') { if (gatedNow()) return err('passcode', 401); try { return ok(await boardLocate(ctx, board, String(body.id || ''), body.outline)); } catch (e) { return err(e.message); } }
  if (route === 'board/source') { if (gatedNow()) return err('passcode', 401); try { return ok({ entry: await boardSource(ctx, board, body) }); } catch (e) { return err(e.message); } }
  if (route === 'board/search') { if (gatedNow()) return err('passcode', 401); try { return ok({ ids: await boardSearch(ctx, board, String(body.q || '')) }); } catch (e) { return err(e.message); } }
  if (route === 'board/remove') return ok({ board: await boardRemove(ctx, board, String(body.id || '')) });
  if (route === 'identify') {
    if (!page) return ok({ page: null });
    if (page.generic) { const [threads, views] = await Promise.all([loadThreads(ctx, pid), loadViews(ctx, pid)]); return ok({ page: { id: page.id, name: page.name, generic: true }, threads: threadsOut(threads), views, off, addons, ...(ctx.reach.me ? { reach: reachSaid(ctx.reach) } : {}) }); }
    const [threads, views] = await Promise.all([loadThreads(ctx, pid), loadViews(ctx, pid)]);
    return ok({ page: { id: page.id, name: page.name, live: !!page.live, draft: !!page.draft, design: page.design || null, optel: page.optel || null, redesign: page.redesign || null, run: !!page.data?.run, flow: page.flow || null, device: page.device || null, eds: page.eds || null, component: page.component ?? null }, threads: threadsOut(threads), views, off, addons, ...(ctx.reach.me ? { reach: reachSaid(ctx.reach) } : {}) });
  }
  if (route === 'analyse') { const bad = needPage(); if (bad) return bad;
    if (!page.optel?.prepared) return ok({ needsAgent: true });
    const audience = body.audience || page.optel.audience, device = body.device || page.optel.device;
    const d = await pageData(ctx, page); const comments = buildComments({ ...d, page }, { audience, device });
    const threads = await loadThreads(ctx, pid); const have = new Set(threads.map((t) => t.sourceId));
    for (const c of comments) { if (have.has(c.id)) continue;
      threads.push({ id: mkId('t'), sourceId: c.id, kind: c.kind, regionId: c.regionId, tensionId: c.tensionId || null, selector: c.selector, locator: c.locator || null, live: c.live || null, quiet: !!c.quiet, candidates: c.candidates || [], lessonIds: c.lessonIds || [], measurement: c.measurement || null, createdAt: now(), resolved: false,
        entries: [{ id: mkId('e'), author: 'optel', text: c.text, why: c.why, at: now() }] }); }
    await saveThreads(ctx, pid, threads);
    return ok({ threads: threadsOut(threads), audienceLine: audienceLine(d.reading, audience), audience, device });
  }
  // "Redesign from a direction": the prepared run (what Stardust did on this site, replayed) for the live page and its draft
  if (route === 'direct/run') { const bad = needPage(); if (bad) return bad; if (!page.data?.run) return err('No redesign is prepared for this page.', 404); return ok({ run: await ctx.assets.json(page.data.run) }); }
  // "Fix the page": the reading (sections, curve, findings with probes), the redesign run, and stored runs for replay
  if (route === 'redesign') { const bad = needPage(); if (bad) return bad; const r = await ctx.store.get(`redesign:${pid}:${query.id || body.id}`); return r ? ok(r) : err('no such redesign', 404); }
  // OpTel, for real on any page: where its data comes from (this server's profiles, else what the extension keeps for the site and sends as
  // `from`, else what was shared for the site), whether this server holds a copy of the key it may read with (never returned), the pull, the issues
  if (route === 'optel/source') { const src = await sourceOf(ctx, url, body.dataFrom || (query.fromDomain ? { domain: query.fromDomain, path: query.fromPath } : null)); if (!src) return err('no page');
    const aliases = page?.data?.aliases ? (await ctx.assets.json(page.data.aliases).catch(() => null))?.media || null : null;
    // a design that replaces a live page: where that page's recorded blocks sit, and which of its parts each section plays (source.json)
    const source = page?.data?.source ? await ctx.assets.json(page.data.source).catch(() => null) : null;
    const regions = page?.data?.regions ? ((r) => (Array.isArray(r) ? r : r?.regions || []).map((x) => ({ id: x.id, selector: x.selector })))(await ctx.assets.json(page.data.regions).catch(() => null)) : null;
    return ok({ ...src, hasKey: await hasKey(ctx, url, src), redesign: !!page?.data?.catalog, code: !!(page?.data?.catalog && page?.eds), aliases, source, regions }); }
  // optel/key: a key shared with everyone on the page's site ({ url, domain, key, from }), or no longer ({ off: true }). The extension's
  // background sends it, for a person who entered the key in the extension's own page: never a page (a key is not typed where a site's
  // scripts run: a browser says where a request comes from, and a page cannot say it is the extension). The person must be one who may read
  // with a shared copy (sharedKeyOk)
  if (route === 'optel/key') { if (method !== 'POST') return err('Share a key with a POST.', 405); if (req.from && !/^chrome-extension:\/\//.test(req.from)) return err('A usage data key is added in the Stardust extension, never in a page.', 403);
    if (!url || !page) return err('Say which page the key is shared for.'); if (!(await sharedKeyOk(ctx, url))) return err('Sharing a usage data key needs access to the site.', 403);
    try { const r = body.off === true ? await unshareKey(ctx, { url, domain: String(body.domain || '') }) : await shareKey(ctx, { url, domain: String(body.domain || ''), key: String(body.key || '').trim(), from: body.from, by: ctx.user?.email || '' }); return ok({ ok: true, ...r }); } catch (e) { return err(e.message, 400); } }
  if (route === 'optel/read') { const src = await sourceOf(ctx, url, body.dataFrom); if (!src) return err('no page'); return optelRead(ctx, { ...src, url, force: !!body.force }); }
  if (route === 'optel/issues') { const bad = needPage(); if (bad) return bad; if (gatedNow()) return err('passcode', 401); if (!ctx.llm) return err('Real Usage Data needs the model (no model key on this server).', 503);
    const input = body.input || {}; if (!Array.isArray(input.sections) || !input.facts) return err('no measurements');
    // the site's memory, per section: what the designer meant, how the nearest thing on the site behaved, the lessons, and where it abstains
    const d = await pageData(ctx, page); const regionOf = (sec) => d.reading.regions.find((r) => r.id === sec.region) || null;
    input.memory = input.sections.map((sec) => { const r = regionOf(sec); if (!r) return null;
      return { section: sec.n, intent: r.intent, precedent: r.precedent, nearest: r.nearestNeighbour, behaved: r.howItBehaved, abstain: r.abstain ? r.abstainStatement || r.novel : null,
        lessons: lessonsById(d.lessons, r.lessonIds).slice(0, 4).map((l) => l.statement) }; }).filter(Boolean);
    const run = issuesRun(ctx, input);
    return { stream: (async function* () { for await (const ev of run.stream) { if (ev.type !== 'issues') { yield ev; continue; }
      // the issues become OpTel threads pinned to their sections; a new read replaces the previous one
      const device = input.facts.device || 'mobile'; const threads = await onThreads(ctx, pid, async (all) => { const threads = all.filter((t) => !(t.kind === 'issue' && (t.device || 'mobile') === device));
      for (const i of ev.issues) { const sec = input.sections.find((x) => x.n === i.section); const r = sec && regionOf(sec);
        threads.push({ id: mkId('t'), sourceId: `issue:${i.id}`, kind: 'issue', device, status: i.status, selector: sec?.sel || null, regionId: r?.id || null, lessonIds: r?.lessonIds || [], offset: { x: 0.9, y: 0 }, probe: i.probe || null, fix: i.status === 'red' || i.status === 'yellow', value: sec?.most != null ? null : sec?.reach ?? null, title: i.title, fixText: i.fix || '', unchecked: i.unchecked || [], createdAt: now(), resolved: false,
          // an issue to fix offers the designer's obvious next question
          entries: [{ id: mkId('e'), author: 'optel', text: i.text, why: i.why, ...(i.status === 'red' || i.status === 'yellow' ? { suggest: ['How to fix?'] } : {}), at: now() }] }); }
      await saveThreads(ctx, pid, threads); return threads; });
      // the measurements behind the issues are kept with them (per device): a reload or a redesign never needs a new read
      await ctx.store.put(`optelread:${sp(ctx, pid)}:${device}`, { at: now(), facts: input.facts, curve: input.curve, sections: input.sections, dims: input.dims || null, summary: ev.summary });
      yield { type: 'result', summary: ev.summary, threads, ms: ev.ms }; } })() }; }
  if (route === 'optel/last') { const bad = needPage(); if (bad) return bad; const r = await ctx.store.get(`optelread:${sp(ctx, pid)}:${body.device === 'desktop' ? 'desktop' : 'mobile'}`); return ok({ read: r || null }); }
  if (route === 'thread/fix') { const bad = needPage(); if (bad) return bad; const threads = await loadThreads(ctx, pid); const t = threads.find((x) => x.id === body.threadId); if (!t) return err('unknown thread', 404); t.fix = !!body.fix; await saveThreads(ctx, pid, threads); return ok({ thread: t }); }
  // the fixes "Fix the page" offers: one per open issue, from its comment thread or OpTel's suggestion (fix.mjs)
  if (route === 'fix/list') { const bad = needPage(); if (bad) return bad; if (gatedNow()) return err('passcode', 401);
    const [threads, views, decisions, cache] = await Promise.all([loadThreads(ctx, pid), loadViews(ctx, pid), loadDecisions(ctx, pid), ctx.store.get(`fixes:${sp(ctx, pid)}`)]);
    const r = await fixList(ctx, { threads, views, decisions, cache: cache || {} }); await ctx.store.put(`fixes:${sp(ctx, pid)}`, r.cache); return ok({ fixes: r.fixes }); }
  // the changes made for the whole site that reach this URL (any page, known or not): the overlay applies the shown ones before the page's own
  // the component canvas: the blocks, their variant picker and docs, for a component page (and a normal page's link to it)
  if (route === 'components') { const p = page?.data?.components; if (!p) return err('no component data for this page', 404); try { return ok(await ctx.assets.json(p)); } catch (e) { return err(String(e.message || e), 404); } }
  // the site's blocks in its design system (C6, the block list): each contract's name and title, read with the designer's token as replies are
  if (route === 'design/blocks') { if (!url) return err('no page'); const ds = await designOf(ctx, sourceFor(ctx, url, ctx.ghToken)).catch((e) => ({ state: 'error', error: e.message }));
    const e = edsOf(url); const rec = e ? await ctx.store.get(mapKey(`${e.org}/${e.site}`)) : null; const kept = rec ? await siteKept(ctx, `${e.org}/${e.site}`, url).catch(() => null) : null; // (whole: every page of the site is in the map, so a count is the site's)
    return ok({ state: ds.state, ...(designNote(ds) ? { note: designNote(ds, { made: 'A block' }) } : {}), site: !!rec?.where, blocks: siteBlocksOf(ds, rec), ...(kept ? { whole: kept.pages.whole, read: kept.pages.read } : {}) }); }
  // The site read with no draft, for its board: the design system as read, the page types, the blocks, and what is known of the pages. From what
  // is kept: no model, no page read, nothing written of the site (site/read reads it). mapped: whether there is a map at all; pages.complete:
  // the site's own list of its pages was read whole; pages.whole: and every page of it is in the map, so a count is the site's
  if (route === 'design/site') { if (!url) return err('no page'); const e = edsOf(url); if (!e) return err('A design system is read for an Edge Delivery site: this page is not on one.', 400);
    let kept; try { kept = await siteKept(ctx, `${e.org}/${e.site}`, url); } catch (x) { console.error('[design/site]', x?.message || x); return err(NOT_KEPT, 503); }
    const { ds, state } = await designStateOf(ctx, url); const pt = pageTypesOf({ context: ds.pack?.context, site: kept.map }); const { rows, ...pages } = kept.pages;
    return ok({ site: state.site, state: ds.state, ...(state.note ? { note: state.note } : {}), mapped: !!kept.map, pageTypes: pt.types, pageTypesFrom: pt.from, blocks: siteBlocksOf(ds, kept.map),
      pages: { ...pages, typed: new Set(pt.types.flatMap((t) => t.pages)).size, at: kept.map?.at || null, fresh: !!kept.map?.where && Date.now() - Date.parse(kept.map.at) < 86400e3 }, design: state }); }
  // the site's design system as Stardust reads it here, and the one uploaded for the site, if any (the menu's Design system)
  if (route === 'design/state') { if (!url) return err('no page'); return ok((await designStateOf(ctx, url)).state); }
  // a design/ folder uploaded for the site: kept in Stardust's store for everyone working on it; used where the site's repository has none
  // (or cannot be read); taken back with design/remove
  if (route === 'design/upload') { if (!url) return err('no page'); const e = edsOf(url); if (!e) return err('A design system is added to an Edge Delivery site: this page is not on one.', 400);
    const got = await uploadOf(body.files); if (got.error) return err(got.error, 400); const site = `${e.org}/${e.site}`; const by = clip(ctx.user?.name || ctx.user?.email || body.author || 'someone', 80);
    // (who it is kept for is said: for everyone who can read the site when this person's access is proven, else for them alone: their own
    // requests read it, also once their access is proven, as long as the site has none shared)
    const mine = !ctx.reach?.shared; await ctx.store.put(uploadKey(site), { files: got.files, sha: got.sha, by, at: now() });
    return ok({ site, sha: got.sha.slice(0, 7), counts: got.counts, left: got.left.slice(0, 20), kept: mine ? 'you' : 'site', says: mine ? `Kept for you only: Stardust has not yet seen that you can read ${site} (open the site with the extension, signed in). Your own requests read it; nobody else's do. Upload it again once you are in, to share it with everyone who can read the site.` : `Kept for everyone who can read ${site}.` }); }
  // the site's design/ as the creator's browser read it from its repository, with the extension's own GitHub token (BROWSER.md): asked with no
  // tree, where to read it (repo, ref) and the tree last read; with a tree only, whether its files are needed; with its files, kept (design.mjs)
  if (route === 'design/read') { if (!url) return err('no page'); const e = edsOf(url); if (!e) return err('A design system is read for an Edge Delivery site: this page is not on one.', 400);
    const site = `${e.org}/${e.site}`; let repos = {}; try { repos = JSON.parse(ctx.env?.SL_DESIGN_REPOS || '{}'); } catch {} const repo = repos[site] || site; const had = await ctx.store.get(browserKey(site, e.ref));
    const tree = typeof body.tree === 'string' && /^[0-9a-f]{7,64}$/.test(body.tree) ? body.tree : null;
    if (!tree) return ok({ repo, ref: e.ref, tree: had?.tree || null });
    if (!body.files) { if (had?.tree === tree) { await ctx.store.put(browserKey(site, e.ref), { ...had, at: now() }); return ok({ have: true, sha: had.sha.slice(0, 7) }); } return ok({ need: true }); }
    const got = await keepBrowserRead(ctx, site, e.ref, { tree, files: body.files, by: ctx.user?.name || ctx.user?.email || '' }); if (got.error) return err(got.error, 400); return ok({ have: true, sha: got.sha.slice(0, 7), counts: got.counts }); }
  // The redesign project's drafts (draft.mjs, docs/REDESIGN.md): the site's draft design systems, kept in Stardust's store for everyone signed
  // in on the site (anyone may change them; pushing needs GitHub access). design/drafts → the list; design/draft { id } → one, with its files,
  // the CSS it drives and its versions; design/draft/new { name, from? } (from: a draft, for an alternative; else the site's design system as
  // Stardust reads it, else an empty one); design/draft/change { id, changes, note }; design/draft/restore { id, version }; design/draft/rename
  // { id, name }; design/draft/remove { id }; design/draft/says { id } → what each version's request did
  if (route === 'design/drafts' || route.startsWith('design/draft')) { if (!url) return err('no page'); const e = edsOf(url); if (!e) return err('A redesign is for an Edge Delivery site: this page is not on one.', 400);
    const site = ctx.siteKey(`${e.org}/${e.site}`); const by = clip(ctx.user?.name || ctx.user?.email || body.author || 'someone', 80); const drafts = draftStore(ctx); // (the site's drafts, or the person's own of it: ctx.reach)
    const shown = (d) => ({ draft: { ...draftMeta(d), counts: draftCounts(d) }, files: d.files, css: d.css, cssText: draftCss(d), versions: (d.versions || []).map(({ n, at, by: who, note }) => ({ n, at, by: who, note })).reverse() });
    const done = (r) => (r.error ? err(r.error, r.status || 400) : null);
    // what a request or a hand did, kept with the version it made (says.mjs): written after the version, twice at most; one that could not be kept
    // is answered all the same, and said not kept (the change itself stands)
    // (own: from the new interface, the custom properties the site's CSS defines. A value the draft did not have yet was the site's; and a token whose
    // name says another colour than it holds now is offered a name, once: rename)
    const keepSay = async (id, r, { own = null, ...x }) => { const v = r.draft; const values = own ? sitedValues(r, own) : r.values; const say = sayOf({ ...x, n: v.version, base: v.version - 1, at: v.at, by: v.by, said: r.said, values }); let kept = true;
      try { await drafts.saveSay(site, id, say); } catch { try { await drafts.saveSay(site, id, say); } catch (er) { kept = false; console.error('[draft say]', er?.message || er); } } return { n: say.n, values: say.values, kept: say, ...(kept ? {} : { unkept: true }) }; };
    try {
      // (pushes: true: each design with the version last saved for the developers, pushed: { version, at }, so "saved" is said of that version only)
      if (route === 'design/drafts') { const [list, pushed] = await Promise.all([drafts.list(site), body.pushes === true ? drafts.lastPushes(site) : null]); return ok({ site: `${e.org}/${e.site}`, drafts: pushed ? list.map((d) => (pushed[d.id] ? { ...d, pushed: pushed[d.id] } : d)) : list }); }
      if (route === 'design/draft/new') { let files = null; let base = null; let css = null; const from = typeof body.from === 'string' && DRAFT_ID.test(body.from) ? body.from : null;
        if (from) { const src = await drafts.get(site, from); if (!src) return err('No such draft.', 404); files = src.files; css = src.css; base = { ...src.base, from: 'draft', draft: from }; }
        else { const source = sourceFor(ctx, url, ctx.ghToken); try { const got = await sourceFiles(ctx, source); if (got) { files = Object.fromEntries(got.files); base = { sha: String(got.sha).slice(0, 12), from: 'site' }; } }
          // (what is said is what was checked: the token, when GitHub refused it or does not show it the repository, and where it is replaced)
          catch (er) { if (body.empty !== true) return err(`The site's design system could not be read to start from: ${clip(designNote({ state: 'error', code: er.code, error: er.message }, { made: 'A draft started now' }) || er.message, 400)} Or start from nothing.`, 409); }
          if (!files) { if (body.empty !== true) return ok({ need: 'empty', error: 'The site has no design system Stardust can read: start from nothing?' }); base = { sha: null, from: 'empty' }; } }
        const d = await newDraft({ site, name: body.name, files, from, base, by }); if (d.error) return err(d.error, 400); if (css) { d.css = JSON.parse(JSON.stringify(css)); d.versions[0].css = d.css; }
        await drafts.create(d); return ok({ ...shown(d), drafts: await drafts.list(site) }); }
      // (a draft taken away in the last week, put back for everyone on the site: removed.mjs)
      if (route === 'design/draft/removed') return ok({ removed: removedSaid(await removedOf(ctx.store, removedSiteKey(`${e.org}/${e.site}`))) });
      const id = String(body.id || ''); if (!DRAFT_ID.test(id)) return err('No such draft.', 404);
      if (route === 'design/draft/back') { const key = removedSiteKey(`${e.org}/${e.site}`); const x = (await removedOf(ctx.store, key)).find((y) => y.id === id); if (!x) return err('It is not kept any more: a draft can be put back for a week.', 404);
        if (!(await drafts.get(site, id))) await drafts.back(site, id, x.held); const left = await dropRemoved(ctx.store, key, id); return ok({ drafts: await drafts.list(site), removed: removedSaid(left) }); }
      if (route === 'design/draft') { const d = await drafts.get(site, id); return d ? ok(shown(d)) : err('No such draft.', 404); }
      // what the project's board draws besides the system: the site's page types (decision 17: the draft's context.json, else the pages'
      // template, else the site's map grouped by blocks) and every block of the site (its map's, and the draft's contracts), with their pages
      if (route === 'design/draft/board') { const d = await drafts.get(site, id); if (!d) return err('No such draft.', 404); let context = null; try { context = d.files['context.json'] ? JSON.parse(d.files['context.json']) : null; } catch {}
        const rec = await siteRecord(ctx.store, url).catch(() => null); const pt = pageTypesOf({ context, site: rec }); const where = rec?.where || {}; const comps = Object.keys(d.files).filter((f) => /^components\/[a-z0-9-]+\.json$/.test(f)).map((f) => f.slice(11, -5));
        const names = [...new Set([...Object.keys(where).filter((n) => !/^(section-)?metadata$/.test(n)), ...comps])].sort();
        return ok({ ...shown(d), pageTypes: pt.types, pageTypesFrom: pt.from, blocks: names.map((name) => ({ name, design: comps.includes(name), where: (where[name] || []).slice(0, 30) })), mapped: !!rec }); }
      // the draft on its coverage (coverage.mjs): every page type's blocks, measured as drawn on the board (cells posted with the version they
      // were measured on), the site's blocks on no page type, and the system's own checks; with cells, kept first (the board's own measure)
      if (route === 'design/draft/coverage') { const d = await drafts.get(site, id); if (!d) return err('No such draft.', 404);
        if (Array.isArray(body.cells)) { const v = Number(body.version); if (!Number.isInteger(v) || v < 1 || v > d.version) return err('Measured on no version of this draft.', 400);
          await drafts.saveCoverage(site, id, { version: v, at: now(), cells: body.cells.slice(0, 600).map(cellOf).filter(Boolean) }); }
        let context = null; try { context = d.files['context.json'] ? JSON.parse(d.files['context.json']) : null; } catch {} const rec = await siteRecord(ctx.store, url).catch(() => null);
        const where = rec?.where || {}; return ok({ coverage: coverageOf({ draft: d, types: pageTypesOf({ context, site: rec }).types, siteBlocks: Object.keys(where).filter((n) => !/^(section-)?metadata$/.test(n) && where[n]?.length), measured: await drafts.coverage(site, id) }) }); }
      // A page migrated to the draft (migrate.mjs; decision 19): design/draft/migrate { id, path, html? } (html: the page's document as the
      // browser read it, else read here) → its document rewritten for the draft by one model call, checked in code, kept with the draft (never
      // written to the site); design/draft/pages { id } → the pages migrated (no documents); design/draft/page { id, path } → one, with its
      // document; design/draft/page/approve { id, path, approved }; design/draft/page/drawn { id, path, version, findings } (the board's
      // measure where it is drawn); design/draft/page/remove { id, path }. A request that brings the version it was made from (migrate's `base`)
      // draws no other one and leaves an approved page, also one approved while it was drawn, unless it says `again`; approve's `at`: the page
      // that was seen, no later one
      if (route.startsWith('design/draft/page') || route === 'design/draft/migrate') { const path = String(body.path || '').replace(/\/index$/, '/').replace(/(.)\/$/, '$1') || '/';
        if (route === 'design/draft/pages') { return ok({ pages: (await drafts.pages(site, id)).map(migrationMeta) }); }
        if (!MIG_PATH.test(path) || path.length > 200) return err('A page of the site, by its path.', 400);
        if (route === 'design/draft/migrate') { if (!ctx.llm) return err('Migrating a page needs the model (no model key on this server).', 503); const d = await drafts.get(site, id); if (!d) return err('No such draft.', 404);
          const based = body.base != null; if (based && Number(body.base) !== d.version) return { status: 409, body: { error: 'The draft changed since. Look, then press again.', version: d.version } };
          const held = async () => based && body.again !== true && (await drafts.page(site, id, path))?.status === 'approved'; const stays = () => ({ status: 409, body: { error: 'It is approved: the approved page stays.', approved: true } }); if (await held()) return stays();
          const rec = await siteRecord(ctx.store, url).catch(() => null); let context = null; try { context = d.files['context.json'] ? JSON.parse(d.files['context.json']) : null; } catch {}
          const type = pageTypesOf({ context, site: rec }).types.find((t) => t.example === path || (based && String(t.example).replace(/(.)\/$/, '$1') === path));
          let original = typeof body.html === 'string' && body.html.length < 400000 ? body.html : null;
          if (!original) { try { const r = await globalThis.fetch(`${new URL(url).origin}${path === '/' ? '/index' : based && type?.example === `${path}/` ? `${path}/index` : path}.plain.html`, { signal: AbortSignal.timeout(8000) }); if (r.ok) original = await r.text(); } catch {} }
          if (!original || !/<div/i.test(original)) return err(`The page ${path} could not be read: open it and migrate it from there.`, 409);
          const siteBlocks = Object.keys(rec?.where || {}); const systemBlocks = Object.keys(d.files).filter((f) => /^components\/[a-z0-9-]+\.json$/.test(f)).map((f) => f.slice(11, -5));
          // (streamed: a whole page's document is a long answer, which the model's API asks to be streamed)
          let answer; try { const req = { ...params(ctx, 'stardust.migrate'), system: MIGRATE_SYSTEM, messages: [{ role: 'user', content: migrateContent({ draft: d, html: original, path, siteBlocks }) }] }; let text = '';
            if (typeof ctx.llm.messages.stream === 'function') { for await (const e of ctx.llm.messages.stream(req)) if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') text += e.delta.text; }
            else { const r = await ctx.llm.messages.create(req); text = (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(''); }
            answer = migrationOf(text); } catch (er) { return err(`Stardust could not migrate the page: ${clip(er?.message || er, 200)}`, 502); }
          if (answer.error) return err(answer.error, 502); if (await held()) return stays();
          const m = { path, version: d.version, at: now(), by, status: 'draft', html: answer.html, notes: answer.notes, checks: migrationChecks({ original, html: answer.html, systemBlocks, siteBlocks }), drawn: [], ...(type ? { type: type.name } : {}) };
          await drafts.savePage(site, id, m); if (page) await keepRecord(ctx, page, url, { action: 'design-system', step: 'run', changes: [{ what: `${d.name}: ${path} migrated, a draft${type ? ` (the ${type.name} example)` : ''}`, kind: 'page', status: 'made' }] });
          return ok({ page: { ...migrationMeta(m), html: m.html } }); }
        const m = await drafts.page(site, id, path); if (!m) return err('That page is not migrated to this draft.', 404);
        if (route === 'design/draft/page') return ok({ page: { ...migrationMeta(m), html: keptOut(m.html) } });
        if (route === 'design/draft/page/approve') { if (body.at != null && body.at !== m.at) return err('The page was drawn again since. Look, then press again.', 409); const n = { ...m, status: body.approved === false ? 'draft' : 'approved', approvedBy: body.approved === false ? undefined : by, at: now() }; await drafts.savePage(site, id, n); return ok({ page: migrationMeta(n) }); }
        if (route === 'design/draft/page/drawn') { if (Number(body.version) !== m.version) return ok({ page: migrationMeta(m), stale: true }); const n = { ...m, drawn: (Array.isArray(body.findings) ? body.findings : []).map((f) => clip(String(f), 300)).slice(0, 20) };
          await drafts.savePage(site, id, n); return ok({ page: migrationMeta(n) }); }
        if (route === 'design/draft/page/remove') { await drafts.dropPage(site, id, path); return ok({ removed: path }); }
        return err('No such route.', 404); }
      // Pushed (push.mjs; decisions 15, 18, 23): with GitHub access to the site (the site's memory's check), the draft to a design branch: its
      // design/, the CSS it drives added to the site's stylesheets, the approved examples as design/examples/<page type>.html; written by the
      // extension's background after its card (or a deployment's server), then told here (design/draft/pushed). design/draft/prompt: the
      // prompt for the whole-site run with the stardust skills, filled with the project's facts
      if (route === 'design/draft/push/plan' || route === 'design/draft/pushed' || route === 'design/draft/prompt') { const d = await drafts.get(site, id); if (!d) return err('No such draft.', 404);
        const approved = (await drafts.pages(site, id)).filter((m) => m.status === 'approved' && m.type); const names = designNames(e, d.name, id);
        // (its branch: never one another design was pushed to last, nor one another design's name makes, unless this one already has it)
        const [held, others] = await Promise.all([drafts.branchHolders(site), drafts.list(site)]); const wanted = new Set(others.filter((o) => o.id !== id).map((o) => siteBranchOf(e, `design ${o.name}`)?.branch));
        const free = names.filter((x) => !held[x.branch] || held[x.branch] === id); const as = free.find((x) => held[x.branch]) || free.find((x) => !wanted.has(x.branch)) || free[0]; const branch = as?.branch;
        if (route === 'design/draft/prompt') { let context = null; try { context = d.files['context.json'] ? JSON.parse(d.files['context.json']) : null; } catch {} const rec = await siteRecord(ctx.store, url).catch(() => null);
          const types = pageTypesOf({ context, site: rec }).types.map((t) => ({ name: t.name, example: approved.find((m) => m.type === t.name)?.path || t.example })); const last = (await drafts.pushes(site, id))[0];
          return ok({ prompt: designPrompt({ siteUrl: `https://main--${e.site}--${e.org}.aem.page/`, org: e.org, site: e.site, branch: last && held[last.branch] === id ? last.branch : branch, types, ...(promptSetup ? { setup: promptSetup } : {}) }), pushed: last || null }); }
        const access = await accessOf(ctx, url); if (!access.has) return err(!access.repo ? 'Pushing a design system needs the site\'s GitHub repository: this page is not on an Edge Delivery site.' : noAccessText(access, 'Pushing a design system'), 403);
        if (route === 'design/draft/push/plan') { if (body.base != null && Number(body.base) !== d.version) return { status: 409, body: { error: 'The draft changed since. Look, then press again.', version: d.version } }; if (!as) { const b = names[0]?.branch; const of = others.find((o) => o.id === held[b]); return err(`The branch this design would be saved on, ${b}, holds another design${of ? `, "${of.name}"` : ''}, and this site's name leaves no room for a branch of its own.`, 409); } const examples = approved.map((m) => ({ type: m.type, path: m.path, html: keptOut(m.html), file: exampleFile(m.type) }));
          return ok({ name: as.name, branch, version: d.version, title: `Design system: ${d.name}`.slice(0, 200), body: designBody({ draft: d, examples, site: e }), files: designFiles({ draft: d, examples }), examples: examples.map(({ type, path: p2, file }) => ({ type, path: p2, file })) }); }
        const pr = String(body.pr || ''); if (!names.some((x) => x.branch === String(body.branch || '')) || (pr && !new RegExp(`^https://github\\.com/${access.repo.replace(/[.]/g, '\\.')}/pull/\\d+$`).test(pr))) return err('That is not a branch or pull request of the site\'s repository.', 400);
        const v = { at: now(), by, branch: body.branch, pr: pr || null, version: Number(body.version) || d.version, via: body.via === 'browser' ? 'browser' : 'server', examples: Array.isArray(body.examples) ? body.examples.filter((p) => typeof p === 'string' && p.length <= 200 && MIG_PATH.test(p)).slice(0, 60) : approved.map((m) => m.path) }; await drafts.savePush(site, id, v);
        if (page) await keepRecord(ctx, page, url, { action: 'design-system', step: 'save', changes: [{ what: `${d.name}, version ${v.version}: pushed to ${v.branch}${v.pr ? ' with its pull request' : ''}`, kind: 'design', status: 'saved' }] });
        return ok({ pushed: v }); }
      // what each version's request did, oldest first (the versions a draft keeps); a version with none was made before they were kept, or brought back
      if (route === 'design/draft/says') { const d = await drafts.get(site, id); if (!d) return err('No such draft.', 404); const kept = new Set((d.versions || []).map((v) => v.n));
        // (base: null where the version it was made on is no longer kept: there is nothing to bring back)
        return ok({ says: (await drafts.says(site, id, Math.max(1, d.version - SAYS + 1))).map((s) => (kept.has(s.base) ? s : { ...s, base: null })) }); }
      // whether a token keeps a name that says its old colour was answered (either way): not asked again
      if (route === 'design/draft/named') { const ns = (Array.isArray(body.n) ? body.n : [body.n]).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, SAYS); if (!ns.length || !(await drafts.get(site, id))) return err('No such draft.', 404); await Promise.all(ns.map((n) => drafts.addToSay(site, id, n, { named: true }))); return ok({ named: ns }); }
      // a request in the project (act or ask's design-system reach, the project open): one model call answers the changes, written as a version
      if (route === 'design/draft/ask') { const text = clip(String(body.text || '').trim(), 4000); if (!text) return err('Say what you would like.'); if (!ctx.llm) return err('The project needs the model (no model key on this server).', 503);
        const d0 = await drafts.get(site, id); if (!d0) return err('No such draft.', 404);
        // what the site's stylesheets write (design-inventory.mjs): the request reads it, and overrides exact rules of it by number
        const inv = await siteInventory(ctx, url).catch(() => []);
        // (the new interface says what the ask was at, on, or null, and which version a measure is of, checked.n: only then the message says so)
        const on = onOf(body.on); const mine = 'on' in body || 'open' in body || Number.isInteger(body.checked?.n); const at = mine ? askedAt(on) : null;
        const own = mine ? (await siteCssFor(url).catch(() => null))?.vars || {} : null;
        const llm = async (messages) => { const r = await ctx.llm.messages.create({ ...params(ctx, 'stardust.system'), system: stableSystem(mine ? SYSTEM_ASK_IN_PLACE : SYSTEM_ASK), messages }); return (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(''); };
        // what an earlier answer drew, as the overlay measured it on its pages and blocks before and after: said in numbers; once (round 1),
        // the overrides that drew no change go back to the model with what those stylesheets still write
        if (body.checked && typeof body.checked === 'object') { const dr = drawnRead(body.checked); const numbers = { frames: dr.frames, changed: dr.changed, rules: dr.seen.length, missed: dr.missed.length, left: dr.left.length, elsewhere: dr.elsewhere.n };
          const of = Number.isInteger(body.checked.n) && body.checked.n > 0 && body.checked.n <= d0.version ? body.checked.n : null;
          if (Number(body.round) === 1 && (dr.missed.length || dr.left.length) && inv.length) { let fx; try { fx = await fixDraft({ llm, d: d0, text, inv, dr, did: dr.targets.map((x) => x.at), at, vars: own }); } catch (er) { fx = { error: String(er?.message || er) }; }
            if (fx && !fx.error && fx.changes.length) { const r = await drafts.commit(site, id, (d) => changeDraft(d, fx.changes, { by, note: clip(`${text} (after drawing)`, 200) }));
              if (!r.error) return ok({ say: fx.say, changed: true, said: r.said, check: fx.check, drawn: numbers, ...shown(r.draft), ...(await keepSay(id, r, { text, on, say: fx.say, counts: fx.counts, after: of || d0.version, own })) }); } }
          // (the measure goes with the request it is of. What it reaches: the names the browser saw change, counted here on the site as kept)
          const say = drawnSays(dr, { inv }); let reach = null;
          if (of) { if (body.checked.reach && typeof body.checked.reach === 'object') { const kept = await siteKept(ctx, `${e.org}/${e.site}`, url).catch(() => null); let context = null; try { context = d0.files['context.json'] ? JSON.parse(d0.files['context.json']) : null; } catch {}
              const comps = Object.keys(d0.files).filter((f) => /^components\/[a-z0-9-]+\.json$/.test(f)).map((f) => [f.slice(11, -5), []]); reach = reachesOf(body.checked.reach, { types: pageTypesOf({ context, site: kept?.map || null }).types, blocks: { ...Object.fromEntries(comps), ...(kept?.map?.where || {}) }, pages: kept?.pages || null }); }
            await drafts.addToSay(site, id, of, { drawn: numbers, drawnSays: plainLine(say, 1200), ...(reach ? { reach } : {}) }).catch((er) => console.error('[draft say]', er?.message || er)); }
          return ok({ say, changed: false, final: true, drawn: numbers, ...(reach ? { reach } : {}), ...shown(d0) }); }
        let answer; try { answer = await askDraft({ llm, d: d0, text, inv, at, vars: own, block: mine && on?.group === 'Blocks' ? on.name : null }); } catch (er) { return err(`Stardust could not answer: ${clip(er?.message || er, 200)}`, 502); }
        if (answer.error) return err(answer.error, 502); if (!answer.changes.length) return ok({ say: answer.say, changed: false, ...(mine && answer.code ? { code: true } : {}), ...shown(d0) });
        const r = await drafts.commit(site, id, (d) => changeDraft(d, answer.changes, { by, note: clip(text, 200) })); // (a draft that has the request's first words for its name gets Stardust's title with its first change; one the person named keeps theirs)
        if (mine && !r.error && d0.version === 1 && answer.title && text.trim().replace(/\s+/g, ' ').startsWith(d0.name)) { const named = await drafts.rename(site, id, nameLine(answer.title)).catch(() => null); if (named) r.draft = { ...r.draft, name: named.name }; }
         if (r.error) return ok({ say: `${answer.say} (It could not be written: ${r.error})`, changed: false, ...shown(d0) });
        if (page) await keepRecord(ctx, page, url, { action: 'design-system', step: 'run', changes: r.said.slice(0, 12).map((w) => ({ what: `${d0.name}: ${w}`, kind: 'design', status: 'made' })) });
        const unread = inv.length ? '' : "The site's stylesheets could not be read here, so only the draft's tokens and rules changed: what the site's CSS writes itself stays."; const wrote = reachSays(answer.counts);
        const kept = await keepSay(id, r, { text, on, say: [answer.say, unread].filter(Boolean).join(' '), wrote, counts: answer.counts, own });
        return ok({ say: [answer.say, wrote, unread].filter(Boolean).join(' '), changed: true, said: r.said, check: answer.check, counts: answer.counts, calls: answer.calls, ...shown(r.draft), ...kept }); }
      if (route === 'design/draft/change') { let changes = body.changes; if (Array.isArray(changes) && changes.some((c) => Array.isArray(c?.overrides))) { const inv = await siteInventory(ctx, url).catch(() => []); changes = changes.map((c) => (Array.isArray(c?.overrides) ? { overrides: withTied(inv, c.overrides.filter((o) => o && typeof o === 'object' && o.set && typeof o.set === 'object')) } : c)); }
        const r = await drafts.commit(site, id, (d) => changeDraft(d, changes, { by, note: body.note })); return done(r) || ok({ ...shown(r.draft), said: r.said, ...(await keepSay(id, r, { text: typeof body.note === 'string' ? body.note : '', on: onOf(body.on), hand: true, own: 'on' in body ? (await siteCssFor(url).catch(() => null))?.vars || {} : null })) }); }
      // (base: the newest version the asker has seen; another change since then is said, and nothing is written. Looked at inside the commit, so two
      // presses at once cannot both pass)
      if (route === 'design/draft/restore') { const base = body.base == null ? null : Number(body.base); let newer = 0; const r = await drafts.commit(site, id, (d) => { if (base != null && base !== d.version) { newer = d.version; return { error: 'The draft changed since. Look, then press again.', status: 409 }; } return restoreDraft(d, body.version, { by }); }, { versions: true });
        if (r.error && newer) return { status: 409, body: { error: r.error, version: newer } }; return done(r) || ok(shown(r.draft)); }
      if (route === 'design/draft/rename') { const name = nameLine(body.name || ''); if (!name) return err('Name it in a few words.'); const d = await drafts.rename(site, id, name); return d ? ok(shown(d)) : err('No such draft.', 404); }
      if (route === 'design/draft/remove') { if (!(await drafts.get(site, id))) return err('No such draft.', 404); const d = await drafts.get(site, id); const held = await drafts.remove(site, id); let back = id;
        await keepRemoved(ctx.store, removedSiteKey(`${e.org}/${e.site}`), { id, kind: 'design', title: clip(d.name, 120), held }).catch((er) => { back = null; console.error('[removed]', er?.message || er); }); return ok({ removed: id, back, drafts: await drafts.list(site) }); }
    } catch (er) { return err(clip(er?.message || er, 300), er?.status || 500); }
    return err('No such route.', 404); }
  // The foundation of a design system as one view (foundation.mjs): a draft's (id), else the site's as Stardust reads it; every token by what
  // it is, what the tokens lack filled from the site's own CSS, the roles and how text reads, what is missing or broken
  if (route === 'design/foundation') { if (!url) return err('no page'); const e = edsOf(url); if (!e) return err('A design system is read for an Edge Delivery site: this page is not on one.', 400);
    const got = await foundationFor(ctx, url, { draft: body.id, keep: body.keep === true, again: body.again === true }); return got.error ? err(got.error, got.status) : ok({ of: got.of, foundation: got.foundation, css: got.css }); }
  if (route === 'design/remove') { if (method !== 'POST') return err('Remove it with a POST.', 405); if (!url) return err('no page'); const e = edsOf(url); if (!e) return err('no site'); await ctx.store.put(uploadKey(`${e.org}/${e.site}`), null); return ok({ removed: true }); }
  // one block's contract in the site's design system (the canvas's properties panel)
  if (route === 'design/contract') { if (!url) return err('no page'); const block = String(body.block || ''); if (!/^[a-z0-9-]{1,60}$/.test(block)) return err('no such block');
    const ds = await designOf(ctx, sourceFor(ctx, url, ctx.ghToken)).catch((e) => ({ state: 'error', error: e.message })); const c = ds.pack?.components?.[block];
    return ok({ state: ds.state, contract: c?.contract || null }); }
  // whether a branch's code has reached its preview (an Edge Delivery host only): its scripts answer
  if (route === 'site/ready') { let u; try { u = new URL(String(body.page || '')); } catch { return err('no page'); } if (!/^[a-z0-9-]+--[a-z0-9-]+--[a-z0-9-]+\.aem\.(page|live)$/.test(u.hostname)) return err('not an Edge Delivery page');
    const r = await fetch(`${u.origin}/scripts/scripts.js`, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(8000) }).catch(() => null); return ok({ ready: !!r?.ok }); }
  // the board's arrangement for this site (elements.mjs): positions per root, connections, reviews, names; shared by everyone on the site
  if (route === 'elements') { if (!url) return err('no page'); return ok({ board: await elementsLoad(ctx.store, elementsKey(ctx, url)) }); }
  if (route === 'elements/save') { if (!url) return err('no page'); if (gatedNow()) return err('passcode', 401); const r = await elementsSave(ctx.store, elementsKey(ctx, url), body); return r.error ? err(r.error) : ok(r); }
  if (route === 'site/changes') { if (!url) return err('no page'); return ok({ changes: await siteChanges(ctx, url) }); }
  // Duplicate (the board): a look of a block copied as a look of its own, a class of its own on the same block with the same CSS and behaviour,
  // shown where the look it copies is; the board connects it as that look's sibling
  if (route === 'elements/duplicate') { if (!url) return err('no page'); if (gatedNow()) return err('passcode', 401);
    const m = /^look:([a-z0-9-]{1,60}):([a-z0-9-]{1,60})$/.exec(String(body.node || '')); if (!m) return err('Only a look of a block is duplicated here.');
    const [, block, cls] = m; const all = await siteChanges(ctx, url); const src = [...all].reverse().find((c) => c.block === block && c.look?.class === cls && c.shown !== false);
    if (!src) return err('That look is not among the site\'s changes.', 404);
    const taken = new Set(all.filter((c) => c.look?.class).map((c) => c.look.class)); let nc = `${cls}-copy`; for (let k = 2; taken.has(nc) && k < 100; k += 1) nc = `${cls}-copy-${k}`; if (nc.length > 60) return err('Its name is too long to copy.');
    const swap = (v) => String(v).replace(new RegExp(`\\.${cls}(?![a-z0-9_-])`, 'g'), `.${nc}`);
    const ops = (Array.isArray(src.ops) ? src.ops : []).map((o) => ({ ...o, ...(typeof o.css === 'string' ? { css: swap(o.css) } : {}), ...(typeof o.js === 'string' ? { js: swap(o.js) } : {}) }));
    const node = `look:${block}:${nc}`; const change = { ...src, proposalId: mkId('p'), ops, look: { ...src.look, class: nc }, node, from: src.from ?? null, at: now(), copyOf: src.proposalId, shown: true };
    await siteEdit(ctx, url, (l) => [...l, change]); return ok({ change, node }); }
  // Replace (the board): a look takes the place of the one it was made from. The first keeps its class, its name and its place, and is drawn as the
  // second is: one change that holds what both did and replaces their changes, so that taking it back brings both looks back
  if (route === 'elements/replace') { const bad = needPage(); if (bad) return bad; if (gatedNow()) return err('passcode', 401);
    const [a, b] = [body.node, body.by].map((x) => /^look:([a-z0-9-]{1,60}):([a-z0-9-]{1,60})$/.exec(String(x || ''))); if (!a || !b || a[1] !== b[1] || a[2] === b[2]) return err('A look replaces another look of the same block.');
    const [node, block, cls] = a; const by = b[2];
    return locked(pageTurn(ctx.space, pid), async () => { const threads = await loadThreads(ctx, pid); const old = liveLook(threads, block, cls), now1 = liveLook(threads, block, by);
      if (!old.length || !now1.length) return err('Both looks have to be made on this page, and be on.', 404);
      const site = await siteChanges(ctx, url); const mine = new Set([...old, ...now1].map((e) => e.proposal.id)); const others = site.filter((c) => c.shown !== false && c.block === block && c.look?.class && !mine.has(c.proposalId));
      if (others.some((c) => c.look.class === cls || c.look.class === by)) return err('One of them was changed on another page.', 409);
      if ([...others.map((c) => c.look), ...threads.flatMap((t) => t.entries).filter((e) => e.proposal?.reach?.block === block && e.proposal.shown !== false && !e.proposal.replacedBy).map((e) => e.proposal.reach.look)].some((l) => l?.class !== by && l?.from?.includes(by))) return err('Another look is made from it.', 409);
      const last = now1.at(-1), first = old.at(-1); const over = last.proposal.reach.look.from?.includes(cls); // (drawn over the first: what that one did is part of it)
      const re = new RegExp(`(['"\`.])${by.replace(/-/g, '\\-')}(?![\\w-])`, 'g'); const swap = (v) => String(v).replace(re, `$1${cls}`);
      const ops = [...(over ? old.flatMap((e) => e.proposal.ops || []) : []), ...now1.flatMap((e) => e.proposal.ops || []).map((o) => ({ ...o, ...(typeof o.css === 'string' ? { css: swap(o.css) } : {}), ...(typeof o.js === 'string' ? { js: swap(o.js) } : {}) }))];
      const look = { ...first.proposal.reach.look, note: last.proposal.reach.look.note || first.proposal.reach.look.note }; const reach = { ...first.proposal.reach, look };
      const name = (v, d) => clip(String(v || '').replace(/[\n"<>]/g, ' ').trim(), 80) || d; const tuners = last.tuners?.length ? JSON.parse(swap(JSON.stringify(last.tuners))) : null;
      const e = { id: mkId('e'), author: 'stardust', text: `"${name(body.names?.by, by)}" took the place of "${name(body.names?.node, cls)}".`, at: now(), node, from: keepFrom(threads, node, `block:${block}`), ...(tuners ? { tuners } : {}),
        proposal: { id: mkId('p'), ops, note: last.proposal.note, reach, replaces: [...mine], shown: true } };
      for (const x of [...old, ...now1]) { x.proposal.replacedBy = e.proposal.id; x.proposal.shown = false; }
      const t = threads.find((x) => x.entries.includes(first)); t.entries.push(e); await saveThreads(ctx, pid, threads);
      const change = { proposalId: e.proposal.id, threadId: t.id, page: pid, pageUrl: clip(url, 400), ...siteReach(reach), ops, node, from: e.from, note: e.proposal.note, shown: true, at: e.at };
      await siteEdit(ctx, url, (l) => [...l.map((c) => (mine.has(c.proposalId) ? { ...c, shown: false } : c)), change]);
      return ok({ change, entry: e, threads: threadsOut(threads.filter((x) => x === t || now1.some((y) => x.entries.includes(y)))) }); }); }
  if (route === 'threads' && method === 'GET') { const bad = needPage(); if (bad) return bad; return ok({ threads: threadsOut(await loadThreads(ctx, pid)) }); }
  if (route === 'threads' && method === 'POST') { const bad = needPage(); if (bad) return bad;
    const threads = await loadThreads(ctx, pid); const t = { id: mkId('t'), sourceId: null, kind: 'designer', regionId: body.regionId || null, tensionId: null, selector: clip(body.selector, 600), offset: body.offset || null, label: clip(body.label, 80), quiet: false, createdAt: now(), resolved: false, entries: [] };
    if (Array.isArray(body.selectors) && body.selectors.length > 1) t.selectors = body.selectors.slice(0, 12).map((x) => clip(x, 600)); // several parts, one comment
    const chosen = chosenOf(body.chosen); if (chosen) t.chosen = chosen; const twin = twinOf(body.twin); if (twin) t.twin = twin;
    if (body.text) t.entries.push({ id: mkId('e'), author: 'designer', text: clip(body.text, 2000), at: now() });
    // the redesign conversation (the toolbar's Stardust): one per page, about the whole page, opened with the prepared design on offer
    if (body.kind === 'redesign') { const rd = page.redesign; if (!rd?.draftUrl) return err('no redesign prepared for this page', 404); const offer = 'Redesign this page, every word and image kept: in a design already made for the site, or a new one I craft?';
      const had = threads.find((x) => x.kind === 'redesign'); if (had) { const e0 = had.entries[0]; if (e0?.redesign && e0.text !== offer) { e0.text = offer; await saveThreads(ctx, pid, threads); } return ok({ thread: had }); }
      Object.assign(t, { kind: 'redesign', selector: 'main', label: 'This page' });
      t.entries.push({ id: mkId('e'), author: 'stardust', text: offer, at: now(), redesign: { design: rd.design, draftUrl: rd.draftUrl, thumbnail: rd.thumbnail, name: rd.designName || rd.design } }); }
    threads.push(t); await saveThreads(ctx, pid, threads); return ok({ thread: t }); }
  if (route === 'thread/selectors') { const bad = needPage(); if (bad) return bad; const threads = await loadThreads(ctx, pid); const t = threads.find((x) => x.id === body.threadId); if (!t) return err('no such thread', 404);
    const sels = (Array.isArray(body.selectors) ? body.selectors : []).slice(0, 12).map((x) => clip(x, 600)); if (sels.length > 1) t.selectors = sels; else delete t.selectors; if (sels[0]) t.selector = sels[0]; if (body.label) t.label = clip(body.label, 80);
    if ('chosen' in body) { const chosen = chosenOf(body.chosen); if (chosen) t.chosen = chosen; else delete t.chosen; }
    await saveThreads(ctx, pid, threads); return ok({ thread: t }); }
  if (route === 'thread/resolve') { const bad = needPage(); if (bad) return bad;
    const threads = await loadThreads(ctx, pid); const t = threads.find((x) => x.id === body.threadId); if (!t) return err('unknown thread', 404); t.resolved = body.resolved !== false; await saveThreads(ctx, pid, threads); return ok({ thread: t }); }
  // a comment deleted: the thread goes, and its changes leave every view
  if (route === 'thread/delete') { const bad = needPage(); if (bad) return bad; const threads = await loadThreads(ctx, pid); const t = threads.find((x) => x.id === body.threadId); if (!t) return err('unknown thread', 404);
    const ids = new Set(t.entries.map((e) => e.proposal?.id).filter(Boolean)); const views = await loadViews(ctx, pid); const inViews = views.map((v) => ({ id: v.id, patches: (v.patches || []).filter((x) => ids.has(x.id)) })).filter((v) => v.patches.length); for (const v of views) v.patches = (v.patches || []).filter((x) => !ids.has(x.id));
    await memoryFor(ctx).dropDecision(pid, t.id);
    // what the thread made that is still a draft goes with it: a new page not written, a look or block made on a block's board (discarded:
    // a fact about that one; one already saved stays saved)
    if (!t.variants) { const np = t.newPage ? [...t.entries].reverse().find((e) => e.newPage && !e.newPage.replacedBy)?.newPage : null; const gone = [];
      if (np && !np.written) gone.push({ on: `page:${np.path}`, what: `the new page ${np.path}${np.title ? `, "${np.title}"` : ''}`, kind: 'page', status: 'discarded' });
      if (!t.newPage) gone.push(...canvasMade(t.entries).map((c) => ({ ...c, status: 'discarded' })));
      const made = new Map(fold(await siteRecords(ctx, page, url)).filter((c) => c.on).map((c) => [c.on, c.status]));
      const list = gone.filter((c) => made.get(c.on) === 'made'); if (list.length) await keepRecord(ctx, page, url, { action: t.newPage ? 'new-page' : 'block', step: 'discard', ...(np ? { scope: { path: np.path, from: pathOf(url) } } : {}), ref: { thread: t.id }, changes: list }); }
    let onSite = []; if (ids.size) await siteEdit(ctx, url, (l) => { onSite = l.filter((c) => ids.has(c.proposalId)); return l.filter((c) => !ids.has(c.proposalId)); });
    const page0 = t.newPage && [...t.entries].reverse().find((x) => x.newPage && !x.newPage.replacedBy)?.newPage; let back = page0 ? `page:${t.id}` : null;
    if (back) await keepRemoved(ctx.store, removedKey(pid, ctx.space), { id: back, kind: 'page', title: clip(page0.title || page0.path || 'A new page', 120), i: threads.indexOf(t), thread: t, onSite, inViews }).catch((er) => { back = null; console.error('[removed]', er?.message || er); }); // (what could not be kept is not offered back)
    gone(t.id); await saveThreads(ctx, pid, threads.filter((x) => x !== t)); await saveViews(ctx, pid, views); return ok({ views, ...(back ? { back } : {}) }); }
  // what one thread knows of the others (memory.mjs): the records and, for a thread, the ledger its next reply gets
  if (route === 'memory') { const bad = needPage(); if (bad) return bad; const [threads, views, decisions] = await Promise.all([loadThreads(ctx, pid), loadViews(ctx, pid), loadDecisions(ctx, pid)]);
    const current = body.threadId || query.threadId || null; const block = threads.find((x) => x.id === current)?.block || body.block || query.block || null;
    return ok({ decisions, ledger: ledger({ threads, decisions, views, current }), site: await siteMemory(ctx, page, url, block), siteChanges: siteChangesText(await siteChanges(ctx, url), pid) }); }
  // Act or ask (intake.mjs): any input read, and either acted on (the output that is clear, what was assumed) or one question asked; an
  // answer (answer: { key, id }) is recorded with its question (records, action question) and not asked again where it holds
  if (route === 'ask/route') { const bad = needPage(); if (bad) return bad; const input = readInput({ text: body.text, refs: Array.isArray(body.refs) ? body.refs : [], outsideQuotes: body.outsideQuotes === true });
    if (!input.text && !(body.refs || []).length) return err('Say what you would like, or attach something.');
    const sel = body.selected && typeof body.selected === 'object' ? { kind: clip(body.selected.kind, 20), id: clip(body.selected.id, 300), name: clip(body.selected.name, 120), selector: clip(body.selected.selector, 300), ...((({ selector, ...x }) => x)(aboutFrom(body.selected) || {})), ...(body.selected.whole === true ? { whole: true } : {}) } : null;
    const scope = { where: WHERE.includes(body.where) ? body.where : 'page', ...(sel ? { selected: sel } : {}), ...(body.empty === true && body.where === 'board-block' ? { empty: true } : {}), ...(typeof body.project === 'string' && DRAFT_ID.test(body.project) ? { project: body.project } : {}) };
    const records = await siteRecords(ctx, page, url); const answers = {}; for (const r of records) if (r.action === 'question' && r.key && r.answer && !answers[r.key]) answers[r.key] = r.answer;
    const { unread, near } = await unreadPaths(ctx, url, input.signals.paths);
    // (the site's blocks, from its map: a request naming one of them for every page goes to that block's board)
    const em = edsOf(url); const map = em ? await ctx.store.get(`blockusage2:${em.org}/${em.site}`).catch(() => null) : null; const blocks = Object.keys({ ...(map?.usage || {}), ...(map?.where || {}) });
    // (the page, when the overlay sent it with nothing selected: the part the words name on it, in code; without it nothing here is new)
    // (a request that rests on usage data by name: does this page have any, read here or in the browser, or a source it can be read from)
    const noData = !!input.signals.data && body.hasData !== true && !(await usageKnown(ctx, page, url, body)); const index = body.page && typeof body.page === 'object' && scope.where === 'page' && !sel ? partsOf(body.page.index) : null; const part = index ? partOf(input.text, index, { tools: toolsOf(body.tools).map((x) => x.name) }) : null;
    let out = decide(input, scope, { base: pathOf(url), unread, near, answers, blocks, noData, tools: toolsOf(body.tools), ...(part && !part.none ? { part } : {}), answer: body.answer && typeof body.answer === 'object' ? { key: clip(body.answer.key, 40), id: clip(body.answer.id, 40) } : null });
    // (nothing claimed in code and something other than the page is named: one small call looks for it; not found, the person is asked to point)
    if (part?.names && out?.rule === 'page' && !out.answered) { if (gatedNow()) return err('passcode', 401); const got = await locatePart(ctx, { text: input.text, index }); if (got.done) noteLlm(ctx, got.done, modelFor(ctx, 'stardust.locate').effort);
      if (got.none) return ok({ point: { says: 'Select the part, or say where it is.' }, rule: 'part' }); if (!got.page) out = decide(input, scope, { base: pathOf(url), answers, blocks, part: { ...got, words: part.words } }); }
    if (out?.answered && !out.answered.remembered && out.answered.key !== 'which-part') await keepRecord(ctx, page, url, { action: 'question', step: 'answered', key: out.answered.key, says: out.answered.question, answer: { id: out.answered.id, title: out.answered.title, output: out.act?.output }, changes: [] });
    // a named block this page does not have (the site's map): its board opens on the most viewed page that uses it (its evidence's pages, else the map's)
    if (out?.act?.output === 'block' && out.act.named && em) { const here = (pathOf(url) || '/').replace(/\.html$/, '').replace(/(.)\/$/, '$1'); const on = map?.where?.[out.act.block] || [];
      if (on.length && !on.includes(here)) { const kept = await ctx.store.get(blockAt(siteOf(url, ctx.profiles), out.act.block).pages).catch(() => null); out.act.at = (kept?.pages || []).find((p) => on.includes(p)) || on[0]; } }
    return ok(out || { act: { output: 'changed-page', text: input.text, parts: input.parts, assumed: [] } }); }
  // The define stage (define.mjs): the page's opportunities from its findings, ranked, with the findings a run would rest on (about a dozen
  // ticked, the rest left out, for the creator to tick: only); then what the creator chose (intents chosen, saved and recorded), merged or
  // reworded, and what they dropped (declined intents, with why), and the output that follows (one: a changed page; several: variants)
  if (route === 'define/opportunities') { const bad = needPage(); if (bad) return bad; const mem = memoryFor(ctx); const [findings, intents] = await Promise.all([mem.findings(page.id).catch(() => []), mem.intents(page.id).catch(() => [])]);
    const usable = findings.filter((f) => f.kind !== 'outcome'); const cut = cutForBrief(usable.filter((f) => !['traffic', 'flow'].includes(f.kind)), { only: Array.isArray(body.only) ? body.only.map(String) : null });
    const card = (f) => ({ id: f.id, kind: f.kind, says: clip(f.says, 300), strength: f.strength, ...(f.who?.label ? { who: f.who.label } : {}) });
    const opportunities = opportunitiesOf(usable.filter((f) => !Array.isArray(body.only) || ['traffic', 'flow'].includes(f.kind) || body.only.includes(f.id)), { pid: page.id, page: pathOf(url), outcomes: findings.filter((f) => f.kind === 'outcome'), intents });
    return ok({ opportunities, findings: { ticked: cut.ticked.map(card), left: cut.left.map(card) }, declined: intents.filter((i) => i.status === 'declined').length }); }
  // Suggested actions (define.mjs actionsOf): the page's opportunities and its open issues, each as what to do in plain words, with its
  // findings as the why, where it applies, and the output act or ask routes its words to (run in advance, here). define/split: what goes
  // into the page itself and what becomes a variant, for the ones ticked (forced: a side the person chose). define/do: the ticked ones
  // kept as chosen intents (in the person's words), and the runs they start: one changed page, the variants, the block fixes
  // With { block }: the block's own reach (its board's signals): the actions of the findings kept for it across the site (block/evidence),
  // each a fix on every page, and one run for the ticked ones. The evidence is the server's own, never what a board holds
  if ((route === 'define/actions' || route === 'define/do') && body.block != null) { const bad = needPage(); if (bad) return bad; const site = siteOf(url, ctx.profiles); const block = String(body.block); if (!site || !BLOCK_NAME.test(block)) return err('A block of a site, by its name.');
    const at = blockAt(site, block); let list; try { list = await memoryFor(ctx).findings(at.pid); } catch (e) { console.error('[block actions]', e?.message || e); return err(`What is known of the ${block} block could not be read. Try again.`, 503); }
    const actions = blockActionsOf(list, { pid: at.pid, page: pathOf(url), block }); if (route === 'define/actions') return ok({ actions, traffic: '', declined: 0, sources: sourcesOf(list.filter((f) => f.where?.block === block)) });
    const byId = new Map(actions.map((x) => [x.id, x])); const seen = new Set(); const ticked = (Array.isArray(body.ticked) ? body.ticked : []).filter((t) => t && byId.has(String(t.id)) && !seen.has(String(t.id)) && seen.add(String(t.id))).slice(0, 12).map((t) => { const x = byId.get(String(t.id)); return { ...x, says: clip(t.says, 600).trim() || x.does }; });
    return ticked.length ? ok({ runs: [blockRunOf(ticked, block)] }) : err('Tick what to do first.'); }
  // for a whole site (its board: { site: true }): the findings kept for it, each an action on the design system, a block or a page; the ones
  // ticked split between them and kept as chosen; one declined not offered again (define/decide, dropped).
  // hold: the request is still to be sent, so none is kept as chosen yet; define/decide { chosen } does it once it was
  if (body.site === true && ['define/actions', 'define/split', 'define/do', 'define/decide'].includes(route)) { const at = siteAt(url, ctx.profiles); if (!at) return err('This page is not on a site Stardust knows.'); const mem = memoryFor(ctx);
    let findings, intents, kept; try { [findings, intents, kept] = await Promise.all([mem.findings(at.pid), mem.intents(at.pid), siteKept(ctx, at.site, url)]); } catch (e) { console.error('[site actions]', e?.message || e); return err('What is known of this site could not be read. Try again.', 503); }
    const paths = new Set(kept.pages.rows.map((r) => pathKey(r.path))); const actions = siteActionsOf(findings, { pid: at.pid, intents, pages: (x) => paths.has(pathKey(x)), blocks: Object.keys({ ...(kept.map?.usage || {}), ...(kept.map?.where || {}) }).filter((b) => BLOCK_NAME.test(b) && !/^(section-)?metadata$/.test(b)) });
    if (route === 'define/actions') return ok({ actions, traffic: '', declined: intents.filter((i) => i.status === 'declined').length, sources: sourcesOf(findings) });
    const byId = new Map(actions.map((a) => [a.id, a])); const seen = new Set(); const pick = (x) => (Array.isArray(x) ? x : []).filter((t) => t && byId.has(String(t.id)) && !seen.has(String(t.id)) && seen.add(String(t.id))).slice(0, 12).map((t) => { const a = byId.get(String(t.id)); return { ...a, says: clip(t.says, 600).trim() || a.does, forced: t.forced, why: t.why }; });
    const save = async (a, side, status) => { const it = intentOf({ id: a.id, says: a.says, reach: { block: 'block', page: 'page', system: 'design system' }[side], where: { site: at.site, ...(side === 'block' ? { block: a.where.block } : side === 'page' ? { page: a.where.page } : {}) }, rests: a.findings.map((f) => f.id), source: 'proposed', status });
      if (it.error || checkIntent(it, findings).length) return null; try { await mem.saveIntent(at.pid, it, { site: at.site }); } catch (e) { console.error('[intents]', e?.message || e); return null; } return it; };
    if (route === 'define/decide') { const asked = pick(body.chosen); const sides = siteSplitOf(asked).sides; const chosen = []; for (const a of asked) { const it = await save(a, sides[a.id].side, 'chosen'); if (it) chosen.push({ id: it.id, says: it.says, rests: it.rests }); }
      const list = pick(body.dropped); const declined = []; for (const a of list) { const it = await save(a, a.side, 'declined'); if (it && page) await keepRecord(ctx, page, url, { action: 'intent', step: 'declined', intent: it.id, says: it.says, findings: it.rests, ...(typeof a.why === 'string' && a.why.trim() ? { why: words(clip(a.why, 300), 40) } : {}), changes: [] }); if (it) declined.push({ id: it.id, says: it.says, rests: it.rests }); }
      return (list.length && !declined.length) || (asked.length && !chosen.length) ? err('That could not be kept. Try again.', 503) : ok({ chosen, declined, act: null }); }
    const ticked = pick(body.ticked); const split = siteSplitOf(ticked); if (route === 'define/split') return ok({ split }); if (!ticked.length) return err('Tick what to do first.');
    const chosen = []; if (body.hold !== true) for (const a of ticked) { const it = await save(a, split.sides[a.id].side, 'chosen'); if (it) chosen.push(it.id); } // (one after the other: without a database they are one value)
    return ok({ split, chosen, runs: siteRunsOf(ticked, split).map((r) => ({ ...r, intents: r.ids.filter((id) => chosen.includes(id)) })) }); }
  if (route === 'define/actions' || route === 'define/split' || route === 'define/do') { const bad = needPage(); if (bad) return bad; const mem = memoryFor(ctx); const site = siteOf(url, ctx.profiles);
    let failed = false; const [findings, intents, threads] = await Promise.all([mem.findings(page.id).catch((e) => { console.error('[actions]', e?.message || e); failed = true; return []; }), mem.intents(page.id).catch(() => []), loadThreads(ctx, pid).catch(() => [])]);
    const em = edsOf(url); const map = em ? await ctx.store.get(`blockusage2:${em.org}/${em.site}`).catch(() => null) : null; const blocks = Object.keys({ ...(map?.usage || {}), ...(map?.where || {}) });
    const routeOf = (text) => decide(readInput({ text, outsideQuotes: body.outsideQuotes === true }), { where: 'page' }, { base: pathOf(url), blocks, answers: {} })?.act?.output || null;
    // (an issue is pinned to its section: the read that found it kept which block that section holds)
    const reads = await Promise.all(['mobile', 'desktop'].map((d) => ctx.store.get(`optelread:${sp(ctx, pid)}:${d}`).catch(() => null))); const blockAtSel = (t) => reads[(t.device || 'mobile') === 'desktop' ? 1 : 0]?.sections?.find((x) => x.sel && x.sel === t.selector)?.block || '';
    const issues = threads.filter((t) => t.kind === 'issue' && t.fix && !t.resolved && ['red', 'yellow'].includes(t.status) && t.fixText).map((t) => ({ id: t.sourceId || t.id, title: t.title, fix: t.fixText, text: t.entries?.[0]?.text || '', selector: t.selector || '', block: blockAtSel(t) }));
    const usable = findings.filter((f) => f.kind !== 'outcome'); const actions = actionsOf(usable, { pid: page.id, page: pathOf(url), outcomes: findings.filter((f) => f.kind === 'outcome'), intents, issues, route: routeOf });
    if (route === 'define/actions') { const f0 = usable.find((f) => f.kind === 'traffic'); return ok({ actions, traffic: f0 ? clip(f0.says, 300) : '', declined: intents.filter((i) => i.status === 'declined').length, sources: sourcesOf(findings), ...(failed ? { failed: true } : {}) }); } // (failed: the findings could not be read, so an empty list does not say there are none)
    // the ticked ones: an action of the list, in the person's words (says), on the side they chose (forced), if they did
    const byId = new Map(actions.map((a) => [a.id, a]));
    const ticked = (Array.isArray(body.ticked) ? body.ticked : []).filter((t) => t && byId.has(String(t.id))).slice(0, 12).map((t) => { const a = byId.get(String(t.id)); const says = clip(t.says, 600).trim();
      return { ...a, says: says || a.does, ...(['page', 'variant', 'block'].includes(t.forced) && a.sides.includes(t.forced) ? { forced: t.forced } : {}) }; });
    const split = splitOf(ticked); if (route === 'define/split') return ok({ split });
    if (!ticked.length) return err('Tick what to do first.');
    const have = new Set(findings.map((f) => f.id)); const kept = [];
    for (const a of ticked) { const r = a.findings.map((f) => f.id).filter((id) => have.has(id)).slice(0, 12); const m = findings.find((f) => r.includes(f.id) && f.measure)?.measure;
      const it = intentOf({ id: a.id, says: a.says, ...(a.who?.label && split.sides[a.id].side === 'variant' ? { who: { label: clip(a.who.label, 160) } } : {}), reach: split.sides[a.id].side === 'block' ? 'block' : 'page',
        where: { site: site || undefined, page: pathOf(url), ...(a.where?.block && /^[a-z0-9-]{1,60}$/.test(a.where.block) ? { block: a.where.block } : {}) }, rests: r, ...(m ? { goal: { measure: m, ...(m.now != null ? { now: m.now } : {}) } } : {}), source: r.length ? 'proposed' : 'stated', status: 'chosen' });
      if (it.error || checkIntent(it, findings).length) continue; await mem.saveIntent(page.id, it, { site }).catch((e) => console.error('[intents]', e?.message || e));
      await keepRecord(ctx, page, url, { action: 'intent', step: 'chosen', intent: it.id, says: it.says, findings: r, changes: [] }); kept.push(it.id); }
    // (a block fix opens on the block's board: on the most viewed page that uses it when this page does not carry it, as a named block does)
    return ok({ split, chosen: kept, runs: runsOf(ticked, split).map((r) => ({ ...r, intents: r.ids.filter((id) => kept.includes(id)) })) }); }
  if (route === 'define/decide') { const bad = needPage(); if (bad) return bad; const mem = memoryFor(ctx); const site = siteOf(url, ctx.profiles); const findings = await mem.findings(page.id).catch(() => []); const have = new Set(findings.map((f) => f.id));
    const list = (x) => (Array.isArray(x) ? x : []).filter((c) => c && typeof c === 'object').slice(0, 8);
    const rests = (c) => (Array.isArray(c.findings) ? c.findings : []).map(String).filter((id) => have.has(id)).slice(0, 12);
    const goalOf = (ids) => { const m = findings.find((f) => ids.includes(f.id) && f.measure)?.measure; return m ? { measure: m, ...(m.now != null ? { now: m.now } : {}) } : undefined; };
    // an intent from an opportunity (its id, so it is not proposed again once declined), or from several merged (an id of their own)
    const idOf = (c) => { const from = (Array.isArray(c.from) ? c.from : [c.id]).map(String).filter((x) => /^i_[a-z0-9]{4,40}$/.test(x)).sort(); return from.length === 1 ? from[0] : intentId('merged', page.id, ...from); };
    const keep = async (c, status) => { const r = rests(c); const it = intentOf({ id: idOf(c), says: clip(c.says, 600), ...(c.who ? { who: { label: clip(c.who, 160) } } : {}), reach: 'page', where: { site: site || undefined, page: pathOf(url), ...(typeof c.block === 'string' && /^[a-z0-9-]{1,60}$/.test(c.block) ? { block: c.block } : {}) },
        rests: r, ...(status === 'chosen' && goalOf(r) ? { goal: goalOf(r) } : {}), source: r.length ? 'proposed' : 'stated', status });
      if (it.error || checkIntent(it, findings).length) return null; await mem.saveIntent(page.id, it, { site }).catch((e) => console.error('[intents]', e?.message || e));
      await keepRecord(ctx, page, url, { action: 'intent', step: status, intent: it.id, says: it.says, findings: r, ...(status === 'declined' && c.why ? { why: words(clip(c.why, 300), 40) } : {}), changes: [] }); return { id: it.id, says: it.says, rests: r }; };
    const chosen = (await Promise.all(list(body.chosen).map((c) => keep(c, 'chosen')))).filter(Boolean); const declined = (await Promise.all(list(body.dropped).map((c) => keep(c, 'declined')))).filter(Boolean);
    return ok({ chosen, declined, act: decideOf(chosen) }); }
  // the brief an action on this page gets (records.mjs briefText; action: variants | new-page | block | comment, with block or blocks) and the
  // agent's recall (about, page, block): what the server would give, to inspect
  if (route === 'memory/brief') { const bad = needPage(); if (bad) return bad; const action = String(body.action || 'variants'); const bl = (Array.isArray(body.blocks) ? body.blocks : [body.block]).filter((b) => typeof b === 'string').slice(0, 30);
    const brief = action === 'comment' ? await actionsBrief(ctx, page, url, bl[0] || null) : await memoryBrief(ctx, page, url, action === 'block' ? { reach: 'block', blocks: bl } : action === 'new-page' ? { reach: 'page', newPage: true, path: clip(body.path, 200) } : { reach: 'page', blocks: bl }, { since: typeof body.since === 'string' ? body.since : null });
    return ok({ brief }); }
  if (route === 'memory/recall') { const bad = needPage(); if (bad) return bad; const sm = await siteMemoryOf(ctx, url); const r = recallText([...(await siteRecords(ctx, page, url)), ...sm.records], { about: clip(body.about, 200), page: clip(body.page, 300), block: clip(body.block, 60) }); return ok(r); }
  // The site's memory (sitememory.mjs), for everyone signed in on the site: what is agreed for it (its items), what people with access did there
  // (their records, as the site's), whether this person may change it (access), and their own preferences and things ruled out, to promote.
  //   memory/site/access   GitHub's answer for this person and the site's repository: asked by this server with the token the extension sends
  //                        on this call only (never kept), kept a while; without a token, the answer kept
  //   memory/site/promote  { record, kind, says }: one of their own (the words they stated) made the site's
  //   memory/site/edit     { id, says }; memory/site/remove { id }
  //   memory/site/rules    { ids, branch, pr, via }: those items written into the site's DESIGN.md (a branch and its pull request, made by the
  //                        extension's background or this server's deployment), now rules waiting there
  // Every change needs access (403 without, with the reason); the site's items are nobody's own memory (memory/forget leaves them).
  // site/access { url }: can this person read the site's content? Asked of the site's content store by this server, with the person's own
  // token when this call brings it (the extension's background sends it on this call, for the tab's own site), kept as the answer only
  // (a yes 12 hours; a no asked again whenever a token comes; nothing when the store cannot be asked). → { shared, why, repo, at, says, checked }
  if (route === 'site/access') { if (!url) return err('no page'); const c = checkable(user, url, page); let checked = false; let why = null;
    if (c.repo && user.token && !ctx.reach.test) { const mem = memoryFor(ctx); const had = await mem.access(readKey(c.repo)).catch(() => null);
      if (!had?.push || Date.now() - Date.parse(had.at) > READ_RECHECK) { const g = await contentRead({ token: user.token, repo: c.repo, fetch: ctx.contentFetch }); why = g.read ? null : g.why;
        if (!g.error) { await mem.saveAccess(readKey(c.repo), g.read, g.why); checked = true;
          // a yes that became a no: what is kept of a site behind a login in this person's browsers goes at once (retention.mjs)
          if (had?.push && !g.read) await accessLost(ctx, url).catch((e) => console.error('[access]', e?.message || e)); } } }
    const reach = checked ? await reachFor(ctx, { user, url, page, person: personOf(user), access: (k) => memoryFor(ctx).access(k) }) : ctx.reach;
    return ok({ ...reachSaid(reach, why), checked, ...(why && !reach.shared ? { asked: why } : {}) }); }
  if (route === 'memory/site/access') { if (!url) return err('no page'); const repo = repoOf(url); if (!repo) return ok(accessSaid({ has: false, repo: null, why: 'no-repo' })); const mem = memoryFor(ctx);
    const had = await mem.access(repo).catch(() => null);
    if (ctx.ghToken) {
      if (!had?.push || Date.now() - Date.parse(had.at) > ACCESS_RECHECK) { const g = await githubAccess({ token: ctx.ghToken, repo, fetch: ctx.ghFetch });
        // GitHub could not be asked: the answer kept stands; without one, that is what is said (never that a token cannot)
        if (g.error) { const a = await accessOf(ctx, url); return ok({ ...(a.has ? a : accessSaid({ ...a, why: g.why })), checked: false }); }
        // the reason of a no is kept with it, so what is said later is what GitHub answered about this token
        await mem.saveAccess(repo, g.push, g.why); return ok({ ...(await accessOf(ctx, url)), checked: true }); } }
    // no token came: what an earlier token could not do says nothing of now (a yes that still holds stays)
    else if (had && !had.push && had.why !== 'no-token') await mem.saveAccess(repo, false, 'no-token');
    return ok({ ...(await accessOf(ctx, url)), checked: false }); }
  if (route === 'memory/site') { const bad = needPage(); if (bad) return bad; const [sm, access, own] = await Promise.all([siteMemoryOf(ctx, url, { others: false }), accessOf(ctx, url), siteRecords(ctx, page, url)]);
    return ok({ site: siteKeyOf(url, ctx.profiles), repo: access.repo, me: memoryFor(ctx).owner, access, items: sm.items, mine: ownPrefs(own, sm.items), shared: sm.records.slice(0, 40), ...(ctx.reach.me ? { reach: reachSaid(ctx.reach) } : {}) }); }
  if (/^memory\/site\/(promote|edit|remove|rules)$/.test(route)) { const bad = needPage(); if (bad) return bad; if (method !== 'POST') return err('Change it with a POST.', 405);
    const access = await accessOf(ctx, url); if (!access.has) return err(noAccessText(access), 403); const key = ctx.siteKey(siteKeyOf(url, ctx.profiles)); const mem = memoryFor(ctx);
    const who = { owner: mem.owner, name: clip(ctx.user?.name || ctx.user?.email || '', 120) }; const items = await mem.siteItems(key); const at = now();
    if (route === 'memory/site/promote') { const kind = body.kind === 'ruled-out' ? 'ruled-out' : 'preference'; const own = await siteRecords(ctx, page, url);
      if (!isOwn(own, { record: String(body.record || ''), kind, says: body.says })) return err('Only your own preferences and what you ruled out, in your words, are made the site\'s.', 400);
      // made the site's, it keeps the scope it was said in (prefs.mjs): the site's memory reaches every run on the site, so what was said
      // for one block says so there too ("… (for the cards block)"); only words that say every page themselves are the whole site's
      const rec = own.find((r) => r.id === body.record); const says = promoted(body.says, prefScope(asRecord(rec) || rec, body.says));
      if (items.some((i) => [says, String(body.says || '')].some((x) => String(i.says).toLowerCase().trim() === x.toLowerCase().trim()))) return ok({ items, already: true });
      const it = itemOf({ kind, says, by: who, at, from: { record: rec.id, path: rec.scope?.path } }); if (it.error) return err(it.error);
      await mem.saveSiteItem(key, it); return ok({ item: it, items: await mem.siteItems(key) }); }
    const one = (id) => items.find((i) => i.id === id);
    if (route === 'memory/site/edit') { const was = one(String(body.id || '')); if (!was) return err('No such item on the site.', 404); const it = itemOf({ ...was, says: body.says, edited: { ...who, at } }); if (it.error) return err(it.error);
      await mem.saveSiteItem(key, it); return ok({ item: it, items: await mem.siteItems(key) }); }
    if (route === 'memory/site/remove') { const n = await mem.dropSiteItem(key, String(body.id || '')); if (!n) return err('No such item on the site.', 404); return ok({ removed: n, items: await mem.siteItems(key) }); }
    // (memory/site/rules) the pull request must be the site's own repository's, its branch Stardust's
    const pr = String(body.pr || ''); if (!new RegExp(`^https://github\\.com/${access.repo.replace(/[.]/g, '\\.')}/pull/\\d+$`).test(pr) || !/^sl-[a-z0-9-]{1,60}$/.test(String(body.branch || ''))) return err('That is not a pull request of the site\'s repository.', 400);
    const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 8); const list = ids.map(one).filter(Boolean); if (!list.length) return err('No such item on the site.', 404);
    for (const i of list) { const it = itemOf({ ...i, kind: 'rule', design: { branch: body.branch, pr }, edited: { ...who, at } }); if (!it.error) await mem.saveSiteItem(key, it); }
    return ok({ items: await mem.siteItems(key), via: body.via === 'browser' ? 'browser' : 'server' }); }
  // everything the memory keeps of the person signed in (else of this browser), to see and export, and to delete (memorydb.mjs mine, forget):
  // memory/mine → { owner, person, spaces, pages, records, findings, intents }; memory/forget { all: true } | { page } | { kind, id }
  // a person's own use of the model (model-usage.mjs): this week by kind of output, today, their uploads, and the limits they have here
  if (route === 'usage/mine') { const l = ctx.usage.limits; return ok({ ...(await ctx.usage.mine()), limits: { requestsAnHour: l.hour || null, uploadBytes: l.uploadMax || null, uploadsBytes: l.uploadTotal || null } }); }
  // everything this server holds of the person, deleted (retention.mjs forgetEverything: their memory, their browsers' threads and versions,
  // uploads, sessions, the engine's conversations, their model use); what they made the site's stays. more: true asks to call again
  if (route === 'memory/forget' && method === 'POST' && body.all === true) { const r = await forgetEverything(ctx, { board: typeof body.board === 'string' ? body.board : null, auth }); return r.error ? err(r.error, r.status || 400) : ok({ ...r, deleted: r.removed.memory, keys: r.removed.keys }); }
  // what the person wrote to sites through Stardust (drafts and pages in a site's content, branches and pull requests in its code): Stardust
  // cannot remove those; the person can, with their own access
  if (route === 'memory/written') return ok(await writtenBy(ctx));
  // what a delete of everything would remove from the store, read instead (retention.mjs everythingOf): each key of the person's own with
  // its value, in parts (more: true, after) when it is large
  if (route === 'memory/export') { const r = await everythingOf(ctx, { board: typeof body.board === 'string' ? body.board : null, after: typeof body.after === 'string' ? body.after.slice(0, 600) : '' }); return r.error ? err(r.error, r.status || 400) : ok(r); }
  if (route === 'memory/mine' || route === 'memory/forget') { const mem = memoryFor(ctx);
    if (!mem.db) return err('This server keeps no memory database: its memory stays under each browser\'s space.', 409);
    if (route === 'memory/mine') return ok(await mem.mine()); if (method !== 'POST') return err('Forget with a POST.', 405);
    const r = await mem.forget({ all: body.all === true, page: typeof body.page === 'string' ? clip(body.page, 200) : null, kind: body.kind, id: typeof body.id === 'string' ? body.id : null });
    return r.error ? err(r.error) : ok(r); }
  // Taste (taste.mjs), this person's own on every site: memory/taste → { tendencies, questions }; memory/taste/decide { key, decision: confirm |
  // decline | edit | delete, says } (confirm: theirs, in the brief as a default; decline: "not me", never proposed again; delete: it and its
  // signals gone); memory/taste/answer { key, pick: a tendency's key | neither } (a question answered once: the kept one confirmed, the other
  // retired). Their own preferences and things ruled out (in their records): memory/prefs/edit { record, kind, says, to }, memory/prefs/forget
  if (route === 'memory/taste') { const tt = await tasteOf(ctx); return ok(tasteView(tt.signals, tt.decisions, tt.answered)); }
  if (route === 'memory/taste/decide') { if (method !== 'POST') return err('Decide with a POST.', 405); const key = String(body.key || ''); if (!tasteKeyOk(key)) return err('No such tendency.', 404); const mem = memoryFor(ctx); const at = now();
    const [trait, blk] = key.split('@'); const block = blk === '*' ? null : blk; const tt = await tasteOf(ctx); const had = tt.decisions.find((d) => d.key === key);
    if (body.decision === 'delete') { await mem.dropTaste(key); await mem.dropSignals({ trait, block }); }
    else if (body.decision === 'confirm' || body.decision === 'decline') { const now0 = tendencies(tt.signals, tt.decisions).find((x) => x.key === key);
      await mem.decideTaste({ key, status: body.decision === 'confirm' ? 'confirmed' : 'declined', at, counter: now0?.counter || 0, ...(had?.says ? { says: had.says } : {}) }); }
    else if (body.decision === 'edit') { const says = String(body.says || '').replace(/\s+/g, ' ').trim().slice(0, 200); if (says.length < 3) return err('Say it in a few words.'); if (had?.status !== 'confirmed') return err('Only your confirmed taste is put in your words.', 409);
      await mem.decideTaste({ ...had, says }); }
    else return err('Decide one of: confirm, decline, edit, delete.');
    const n = await tasteOf(ctx); return ok(tasteView(n.signals, n.decisions, n.answered)); }
  if (route === 'memory/taste/answer') { if (method !== 'POST') return err('Answer with a POST.', 405); const tt = await tasteOf(ctx); const q = tasteView(tt.signals, tt.decisions, tt.answered).questions.find((x) => x.key === body.key);
    if (!q) return err('That question is not waiting.', 404); const ds = answerOf(q, String(body.pick || '')); if (!ds) return err('Pick one of its options.'); const mem = memoryFor(ctx); const at = now();
    const now0 = new Map(tendencies(tt.signals, tt.decisions).map((x) => [x.key, x.counter])); for (const d of ds) await mem.decideTaste({ ...(tt.decisions.find((x) => x.key === d.key) || {}), ...d, counter: now0.get(d.key) || 0 }); await mem.decideTaste({ key: `q:${q.key}`, status: 'answered', at, pick: String(body.pick) });
    if (page) await keepRecord(ctx, page, url, { action: 'question', step: 'answered', key: q.key.replace(/[^a-z0-9-]/g, '-').slice(0, 40), says: q.says, answer: { id: String(body.pick).slice(0, 40), title: q.options.find((o) => o.id === body.pick)?.title || '' }, changes: [] });
    const n = await tasteOf(ctx); return ok(tasteView(n.signals, n.decisions, n.answered)); }
  if (route === 'memory/prefs/edit' || route === 'memory/prefs/forget') { if (method !== 'POST') return err('Change it with a POST.', 405); const mem = memoryFor(ctx); if (!mem.db) return err('This server keeps no memory database: its memory stays under each browser\'s space.', 409);
    const to = route === 'memory/prefs/edit' ? String(body.to || '').replace(/\s+/g, ' ').trim().slice(0, 300) : null; if (to != null && to.length < 3) return err('Say it in a few words.');
    const n = await mem.editPref({ record: String(body.record || ''), kind: body.kind === 'ruled-out' ? 'ruled-out' : 'preference', says: String(body.says || ''), to }); return n ? ok({ changed: n }) : err('No such preference of yours.', 404); }
  if (route === 'site/progress') { const bad = needPage(); if (bad) return bad;
    try { return ok(await siteProgress(ctx, page, url)); } catch (e) { console.error('[progress]', e?.message || e); return err('What is not saved yet could not be read. Try again.', 503); } }
  if (route === 'views' && method === 'GET') { const bad = needPage(); if (bad) return bad; return ok({ views: await loadViews(ctx, pid) }); }
  // reset = this page from scratch: threads, views, the kept OpTel reads, and the cached pull (the next read pulls the visits again)
  if (route === 'reset') { if (method !== 'POST') return err('Reset with a POST.', 405); const bad = needPage(); if (bad) return bad; const all = await loadThreads(ctx, pid);
    // (a new page not saved yet can be put back for a week, as when it is deleted by itself)
    for (const [i, t] of all.entries()) { const np = t.newPage && [...t.entries].reverse().find((x) => x.newPage && !x.newPage.replacedBy)?.newPage; if (np && !np.written) await keepRemoved(ctx.store, removedKey(pid, ctx.space), { id: `page:${t.id}`, kind: 'page', title: clip(np.title || np.path || 'A new page', 120), i, thread: t }).catch((er) => console.error('[removed]', er?.message || er)); }
    for (const t of all) gone(t.id); await saveThreads(ctx, pid, []); await saveViews(ctx, pid, []); await memoryFor(ctx).clearDecisions(pid); await ctx.store.put(`fixes:${sp(ctx, pid)}`, null);
    for (const m of modules) if (m.reset) await m.reset(ctx, { url, pid, space: ctx.space }); await siteEdit(ctx, url, (l) => l.filter((c) => c.page !== pid));
    for (const d of ['mobile', 'desktop']) await ctx.store.put(`optelread:${sp(ctx, pid)}:${d}`, null);
    // an hourly pull (a very large site) takes a minute and is the same for everyone: a reset keeps it (Read again pulls anew)
    const src = await sourceOf(ctx, url, body.dataFrom); if (src && !src.hourly) await ctx.store.put(`optelpack3:${src.domain}${src.path}`, null);
    return ok({ threads: [], views: [] }); }

  // A change is shown or hidden on the page and, separately, used or not: only used changes are in the view that next steps (EDS) take. Both are persisted.
  if (route === 'use') { const bad = needPage(); if (bad) return bad;
    const threads = await loadThreads(ctx, pid); const t = threads.find((x) => x.id === body.threadId); const e = t?.entries.find((x) => x.proposal?.id === body.proposalId); if (!e) return err('unknown proposal', 404);
    const views = await loadViews(ctx, pid); let v = views.find((x) => x.id === body.viewId);
    if (body.used === false) { if (v) v.patches = v.patches.filter((p) => p.id !== e.proposal.id); }
    else { if (!v) { v = { id: mkId('v'), name: `View ${views.length + 1}`, at: now(), patches: [] }; views.push(v); }
      if (!v.patches.some((p) => p.id === e.proposal.id)) v.patches.push({ id: e.proposal.id, ops: e.proposal.ops, note: e.proposal.note, threadId: t.id, selector: t.selector, candidateId: e.proposal.candidateId || null, ...(e.proposal.reach ? { reach: e.proposal.reach } : {}), at: now() });
      e.proposal.shown = true; }
    await Promise.all([saveViews(ctx, pid, views), saveThreads(ctx, pid, threads)]); return ok({ views, view: v || null, thread: t }); }
  // one of two ways of a new block is picked: said on both, here and in the site's list. Nothing goes: the other stays as its alternative
  if (route === 'block/pick') { const bad = needPage(); if (bad) return bad; const name = String(body.name || ''); if (!BLOCK_NAME.test(name)) return err('Which block?');
    const threads = await loadThreads(ctx, pid); const all = threads.flatMap((t) => t.entries.map((e) => e.proposal?.block).filter(Boolean)); const set = (all.find((b) => b.name === name && b.twin) || (await siteChanges(ctx, url)).map((c) => c.block).find((b) => b?.name === name && b.twin))?.twin.set;
    if (!set) return err('That block has no other way to pick from.', 404); let here = false; for (const b of all) if (b.twin?.set === set) { b.twin.pick = name; here = true; }
    if (here) await saveThreads(ctx, pid, threads); await siteEdit(ctx, url, (l) => l.map((c) => (c.block?.twin?.set === set ? { ...c, block: { ...c.block, twin: { ...c.block.twin, pick: name } } } : c)));
    return ok({ picked: name, set }); }
  if (route === 'show') { const bad = needPage(); if (bad) return bad; const set = body.shown || {}; let site = false;
    const threads = await loadThreads(ctx, pid); for (const t of threads) for (const e of t.entries) if (e.proposal && e.proposal.id in set) { e.proposal.shown = !!set[e.proposal.id]; if (e.proposal.reach) site = true; }
    // a change switched on is not replaced any more; one that took the place of others takes it again over those that are off (undone, then done again)
    if (body.back === true) { const all = threads.flatMap((t) => t.entries.map((e) => e.proposal).filter(Boolean)); const on = all.filter((p) => set[p.id]); for (const p of on) delete p.replacedBy; for (const p of on) for (const q of all) if (p.replaces?.includes(q.id) && q.shown === false) q.replacedBy = p.id; }
    // a change made for every page: the site's list follows, so every page of the site shows or hides it on its next load
    if (site) await siteEdit(ctx, url, (l) => l.map((c) => (c.proposalId in set ? { ...c, shown: !!set[c.proposalId] } : c)));
    await saveThreads(ctx, pid, threads);
    // a look or block made on a block's board, taken off it (discarded) or put back (made again): recorded when the board's run recorded it
    const toggled = threads.filter((t) => !t.variants && !t.newPage).flatMap((t) => t.entries.filter((e) => e.proposal && e.proposal.id in set && (e.node?.startsWith('look:') || e.proposal.block)));
    const flips = toggled.flatMap((e) => canvasMade([{ ...e, proposal: { ...e.proposal, replacedBy: undefined } }]).map((c) => ({ ...c, what: '', status: set[e.proposal.id] ? 'made' : 'discarded', why: set[e.proposal.id] ? 'put back on the board' : '' })));
    if (flips.length) { const known = new Set(fold(await siteRecords(ctx, page, url)).map((c) => c.on)); const list = flips.filter((c) => known.has(c.on));
      if (list.length) await keepStatus(ctx, page, url, { action: 'block', step: list.some((c) => c.status === 'made') ? 'show' : 'discard', scope: { block: list[0].block }, changes: list }); }
    return ok({ threads: threadsOut(threads) }); }

  const gated = gatedNow();
  // who answers a message in a thread (the overlay asks while it captures the screen, so the right agent shows from the start)
  if (route === 'route') { const bad = needPage(); if (bad) return bad; if (gatedNow()) return err('passcode', 401); const src = await sourceOf(ctx, url, body.dataFrom); if (!ctx.llm || !src || !(await hasKey(ctx, url, src))) return ok({ agent: 'stardust' });
    const t = (await loadThreads(ctx, pid)).find((x) => x.id === body.threadId); return ok({ agent: await whoAnswers(ctx, { text: clip(body.text, 2000), thread: { entries: t?.entries || [] } }) }); }
  // requests that fit the part a comment was just opened on one short call (about a second, 8 s at most); nothing is stored
  if (route === 'suggest') { const bad = needPage(); if (bad) return bad; if (gated) return err('passcode', 401); if (!ctx.llm) return ok({ suggest: [] }); const t0 = performance.now(); let timer;
    try { const got = await Promise.race([suggestFor(ctx, { part: clip(body.part, 200), html: typeof body.html === 'string' ? body.html : '', page: page.name }), new Promise((_, no) => { timer = setTimeout(() => no(new Error('the suggestions took too long')), Number(ctx.env?.SL_SUGGEST_MS) || 8000); })]);
      noteLlm(ctx, got.done, modelFor(ctx, 'stardust.suggest').effort); console.log(`[suggest] ${pid} ${got.done.model || ''} ${Math.round(performance.now() - t0)} ms · ${got.suggest.join(' · ')}`); return ok({ suggest: got.suggest }); }
    catch (er) { console.error('[suggest]', pid, er?.message || er); return ok({ suggest: [] }); } finally { clearTimeout(timer); } }
  // a question answered in a card of its own kind (answer.mjs), and the guide its answers name (one section, or the list of them)
  if (route === 'answer') { const bad = needPage(); if (bad) return bad; if (gated) return err('passcode', 401); if (!ctx.llm) return err('No model here: questions cannot be answered.', 503); return answerRoute(ctx, page, { ...body, url, board }); }
  if (route === 'guide') { const all = guideSections(); const id = query.section || body.section; if (!id) return ok({ sections: all.map(({ id: i, title }) => ({ id: i, title })) }); const s = all.find((x) => x.id === String(id).replace(/^g:/, '')); return s ? ok({ section: s }) : err('no such section', 404); }
  // the quick edit: the sliders for a part just selected, before anything is asked (one short call, 8 s at most; without a model, or when it
  // fails, from code). Nothing is stored: the set is the browser's until the first gesture
  if (route === 'tune/offer') { const bad = needPage(); if (bad) return bad; if (gated) return err('passcode', 401); const selector = String(body.selector || '').trim(); if (!selector || selector.length > 600 || /[{};<`]/.test(selector)) return err('Which part of the page?');
    const target = { selector, html: typeof body.html === 'string' ? body.html.slice(0, 8000) : '', css: typeof body.css === 'string' ? body.css.slice(0, 4000) : '' }; const reach = reachOf(body.reach); const code = () => ok({ tuners: quickDefaults(target), tunote: '', from: 'code' }); if (!ctx.llm || ctx.env?.SL_QUICK === 'code') return code();
    let timer; try { const got = await Promise.race([quickTuners(ctx, { part: clip(body.part, 200), page: page.name, target, reach }), new Promise((_, no) => { timer = setTimeout(() => no(new Error('the quick edit took too long')), Number(ctx.env?.SL_QUICK_MS) || 8000); })]);
      noteLlm(ctx, got.done, modelFor(ctx, 'stardust.tuners').effort); return ok({ tuners: got.tuners, tunote: got.tunote, from: 'model' }); }
    catch (er) { console.error('[quick]', pid, er?.message || er); return code(); } finally { clearTimeout(timer); } }
  if (route === 'reply') { const bad = needPage(); if (bad) return bad; if (gated) return err('passcode', 401); return remembered(ctx, page, url, body.threadId, await busy(ctx, pid, body.threadId, body.refs?.length ? 'stardust' : body.agent, await reply(ctx, page, { ...body, board })), { canvas: canvasOf(body) }); }
  // a new page (use case 1): the creator's intent and attachments, the path it takes; made by the engine in a thread of the page it was started from
  // page variants (use case 5): the data view of this page (C3), then N variants from the creator's intent; the list of what was made and written
  // skills plugged into this page's site (skills.mjs): listed, installed (pinned to a commit), removed
  // a site's skills (the board's Usage data panel, its install screen): listed for everyone on the site; installed and removed only by people
  // who can push to the site's repository (a skill's code runs in the extension of everyone working on the site): the site's memory's proof,
  // GitHub's answer as this server last asked it (accessOf); can: whether this person may
  // (with no people, on this computer only: whoever runs the server installs)
  if ((route === 'skills/install' || route === 'skills/remove') && edsOf(url) && ctx.reach.me) { const access = await accessOf(ctx, url); if (!access.has) return err(skillsNoAccess(access), 403); }
  if (route === 'skills') { const e = edsOf(url); if (!e) return ok({ skills: [] }); let list = (await ctx.store.get(skillsKey(e))) || []; const access = ctx.reach.me ? await accessOf(ctx, url) : { has: true };
    // a skill installed before its files' digests were recorded gets them now, read at its pinned commit as an install reads them (two skills a
    // call at most; one whose files cannot be read stays without, and the sandbox does not run it)
    const bare = list.filter((x) => x && x.kind !== 'remedies' && !x.digests).slice(0, 2);
    if (bare.length) { let got = 0; for (const sk of bare) { const g = await skillDigests(sk, ctx.skillFetch || globalThis.fetch).catch(() => null); if (g?.digests) { sk.digests = g.digests; got += 1; } }
      if (got) { const now2 = (await ctx.store.get(skillsKey(e))) || []; list = now2.map((x) => (x && !x.digests ? { ...x, ...(bare.find((b) => b.id === x.id && b.ref === x.ref && b.digests) ? { digests: bare.find((b) => b.id === x.id && b.ref === x.ref).digests } : {}) } : x)); await ctx.store.put(skillsKey(e), list); } }
    return ok({ skills: list, site: `${e.org}/${e.site}`, can: access.has, ...(access.has ? {} : { why: skillsNoAccess(access) }) }); }
  if (route === 'skills/install') { const e = edsOf(url); if (!e) return err('Skills plug into an Edge Delivery site.'); const k = skillOf(body.skill); if (k.error) return err(k.error);
    // its files must be there at that commit, where the browser will load them from, or it is not installed; the digest of each file's
    // content is kept with the skill (the files it names and what they import from their repository): the sandbox runs only files that have it
    if (k.kind !== 'remedies') { const g = await skillDigests(k, ctx.skillFetch || globalThis.fetch).catch(() => ({ error: 'its files could not be read' }));
      if (g.missing) return err(`Not installed: ${g.missing.path} ${g.missing.why} in ${k.repo} at ${k.ref}.`, 422); if (g.error) return err(`Not installed: ${g.error}`, 422); k.digests = g.digests; }
    // an instruction skill is read here, once, at its commit (never run): its text kept with it
    if (k.kind === 'remedies') { let got = null; try { const res = await (ctx.skillFetch || globalThis.fetch)(`${skillBase(k)}${k.files.text}`); got = res?.ok ? instructionsOf(await res.text()) : null; } catch {}
      if (!got) return err(`Not installed: ${k.files.text} could not be read in ${k.repo} at ${k.ref}.`, 422); Object.assign(k, got); }
    const r = installSkill((await ctx.store.get(skillsKey(e))) || [], k, { by: ctx.user?.name || ctx.user?.email || '', at: now() }); if (r.error) return err(r.error, 409);
    await ctx.store.put(skillsKey(e), r.list); return ok({ skills: r.list, installed: k.id, replaced: r.replaced }); }
  if (route === 'skills/remove') { const e = edsOf(url); if (!e) return err('no site'); const had = (await ctx.store.get(skillsKey(e))) || []; const list = had.filter((x) => x.id !== String(body.id || ''));
    if (list.length === had.length) return err('That skill is not installed on this site.', 404); await ctx.store.put(skillsKey(e), list); return ok({ skills: list }); }
  // what the creator's browser reads a page's real traffic with: the production domain and path the page is mapped to, and its Optel key
  // (read-only telemetry, given to a signed-in creator of this site so the extension's background reads it: friction, evidence skills in its
  // sandbox). Its key is the extension's own (kept there, entered in its own page): this route answers what a read needs besides it, never a
  // key: where the page's data comes from, the read's settings, and whether this server holds a copy it may read with for this person
  // (shared: the extension then leaves the read to the server, as without the extension). The background asks; it never forwards this route
  // for a page
  if (route === 'optel/access') { if (req.from && !/^chrome-extension:\/\//.test(req.from)) return err('This is the Stardust extension\'s own to ask.', 403);
    const src = await sourceOf(ctx, url, body.from); if (!src) return err('no page');
    return ok({ domain: src.domain, path: src.path, mapped: src.mapped, hourly: src.hourly, locales: src.locales, minDays: src.minDays, shared: await hasKey(ctx, url, src) }); }
  // measures (outcomes.mjs): the page's probes, a probe for a version, an outcome read in the browser or here, kept as a finding and a record
  { const r = await measuresRoute({ route, body, ctx, url, page, pid, ok, err, needPage, gated }); if (r) return r; }
  // what the creator's browser read for this page, kept as its findings (the person's memory): friction from its Optel read (in the extension,
  // the key held there), or an evidence skill's findings (run in the extension's sandbox); each checked again here. A source's findings
  // take the place of the ones it gave before, and only those
  // A block's evidence across the site (DESIGNER.md decision 21, block-evidence.mjs): its friction read on the 30 most viewed pages that use it
  // (in the extension's background, the key held there), kept here at block reach (the block and the site, no page), each finding checked
  // again; the pages it was read on, most viewed first, kept with it for its probes (outcomes.mjs) and its drafts on the pages it affects most
  if (route === 'block/evidence/keep' || route === 'block/evidence') { const site = url ? siteOf(url, ctx.profiles) : null; const block = String(body.block || query.block || '');
    if (!site || !BLOCK_NAME.test(block)) return err('A block of a site, by its name.'); const mem = memoryFor(ctx); const at = blockAt(site, block);
    if (route === 'block/evidence') { let kept = await ctx.store.get(at.pages).catch(() => null); const e = edsOf(url); const map = e ? await ctx.store.get(`blockusage2:${e.org}/${e.site}`).catch(() => null) : null;
      // read here when the browser could not (no extension, or no key there) and this server holds the site's key: the same read, once a day
      // (again: a person's own "Read again").
      // (index: the pages' own blocks as the overlay lists them, for placing; browser: what the extension's read said when it failed.) A read
      // that keeps nothing says why, and that is kept and logged: no key anywhere, a key refused, an error
      if (body.read === true && (body.again === true || !(kept?.at && Date.now() - Date.parse(kept.at) < 86400e3))) { const said = typeof body.browser === 'string' ? clip(body.browser, 160) : '';
        if (!(map?.where?.[block] || []).length) await keepBlockTried(ctx, at, block, 'the site\'s map has no page with this block yet: nothing was read', 'server');
        else { const indexes = body.index && typeof body.index === 'object' && JSON.stringify(body.index).length < 600000 ? body.index : null;
          const r = await blockServerRead(ctx, url, block, map.where[block], body.dataFrom, indexes).catch((er) => ({ error: `the usage data could not be read (${clip(er?.message || er, 120)})` }));
          if (r && !r.error && !r.nokey) { await keepBlockEvidence(ctx, mem, site, at, block, r); if (['time', 'size'].includes(r.window?.ended) || r.window?.failed) console.error(`[block evidence] ${block}: ${r.window.says}`); }
          else await keepBlockTried(ctx, at, block, r?.nokey ? `${said ? `the browser could not read the usage data (${said}), and ` : ''}there is no usage data key for ${r.domain || 'this site'}${said ? ' on the server' : ', in the browser or on the server'}: nothing was read` : `${r?.error || 'the usage data could not be read'}${said ? `; the browser's read said: ${said}` : ''}`, 'server'); }
        kept = await ctx.store.get(at.pages).catch(() => null); }
      const note = blockReadNote(kept);
      return ok({ findings: await mem.findings(at.pid).catch(() => []), pages: kept?.pages || (map?.where?.[block] || []).slice(0, BLOCK_PAGES), views: kept?.views || null, read: kept?.at || null, ...(kept?.at && kept.window ? { window: kept.window } : {}), ...(note ? { note } : {}), ...(kept?.by ? { by: kept.by } : {}) }); }
    // the block's own friction, and nearby: the rest of its pages' friction (the live site's markup can name the block otherwise), six at most
    const raw = Array.isArray(body.findings) ? body.findings.slice(0, 24) : []; const rawNear = Array.isArray(body.nearby) ? body.nearby.slice(0, 6) : []; const fric = (f) => !f.error && f.kind === 'friction' && f.source.kind === 'optel' && f.source.id === FRICTION;
    const own = raw.map(findingOf).filter((f) => fric(f) && f.where?.block === block); const near = rawNear.map(findingOf).filter((f) => fric(f) && f.where?.block !== block); const list = [...own, ...near];
    const left = checkFindings(list); if (own.length < raw.length) left.unshift(`${raw.length - own.length} of them are not friction of the ${block} block`); if (left.length) return err(`Those findings do not hold: ${left.slice(0, 3).join('; ')}`, 400);
    const pages = [...new Set((Array.isArray(body.pages) ? body.pages : []).filter((x) => typeof x === 'string' && /^\/[^\s?#]{0,300}$/.test(x)))].slice(0, BLOCK_PAGES);
    const views = body.views && typeof body.views === 'object' ? Object.fromEntries(pages.filter((x) => Number.isFinite(body.views[x])).map((x) => [x, Math.round(body.views[x])])) : {};
    await mem.saveFindings(at.pid, { site, replace: ['optel'], kinds: ['friction'], sourceIds: [FRICTION], list }); const window = body.window && typeof body.window === 'object' ? windowOf(body.window) : null; if (window && (['time', 'size'].includes(window.ended) || window.failed)) console.error(`[block evidence] ${block}: ${window.says} (the browser's read)`);
    await ctx.store.put(at.pages, { pages, views, at: now(), by: 'browser', ...(window ? { window } : {}) }); return ok({ kept: own.length, nearby: near.length, pages }); }
  // a block's code saved (Save code on its board: the extension's background, or this deployment's own route): where (its branch, its pull
  // request), who wrote it; its new looks and revisions recorded saved (action block). A new look is for authors to apply: no page changed
  // a revision's behaviour drawn on the drafts before its code is saved: the same replay the block's module will run (site-write.mjs), checked
  // as that code is, given as a script for the drafts' frames (they are the site's own pages, in the creator's browser)
  if (route === 'block/replay') { const block = String(body.block || ''); if (!BLOCK_NAME.test(block)) return err('A block, by its name.'); const ops = Array.isArray(body.ops) ? body.ops.slice(0, 200) : [];
    const bad = timed(ctx, 'codeFindings', () => codeFindings({ revisions: [{ block, ops }] })); if (bad.length) return err(`This behaviour cannot be drawn or saved: ${bad.slice(0, 3).join('; ')}.`, 400);
    return ok({ js: replaySnippet(block, ops) }); }
  if (route === 'block/written') { const site = url ? siteOf(url, ctx.profiles) : null; const block = String(body.block || ''); if (!site || !BLOCK_NAME.test(block)) return err('A block of a site, by its name.');
    if (typeof body.branch !== 'string' || !/^sl-[a-z0-9-]{1,60}$/.test(body.branch)) return err('The block\'s branch (sl-…).');
    if (body.pr != null && body.pr !== '' && !ownPull(url, body.pr)) return err('That is not a pull request of this page\'s site: nothing was recorded.', 400); const pr = typeof body.pr === 'string' && body.pr ? body.pr : null;
    const via = body.via === 'browser' ? 'browser' : 'server'; const key = `blockcode:${site}:${block}`; await ctx.store.put(key, { branch: body.branch, ...(pr ? { pr } : {}), via, at: now() });
    const looks = (Array.isArray(body.looks) ? body.looks : []).filter((c) => typeof c === 'string' && LOOK.test(c)).slice(0, 12);
    // (ago: when the code was read, readAt; its answer then counts what was kept. asked: false, its developers were not asked: written, not saved)
    const read = readAt(body.ago); const half = !!read && body.asked === false; const status = half ? 'made' : 'saved'; const why = `its code on ${body.branch}${pr ? ', a pull request for the site\'s code owner' : ''}`;
    const changes = [...looks.map((c) => ({ ...lookChange({ block, class: c }), status, why })), ...(Array.isArray(body.revisions) && body.revisions.length ? [{ on: `block:${block}`, what: `the ${block} block, revised`, kind: 'design', block, status, why }] : []),
      // (a block made here, a direction or a new block, whose code this save was: its own record says so)
      ...(typeof body.made === 'string' && BLOCK_NAME.test(body.made) && (body.made === block || body.made.startsWith(`${block}-`)) ? [{ ...blockChange({ name: body.made }), what: '', status, why }] : [])];
    const repo = edsOf(url); let kept = null; if (page) kept = await keepStatus(ctx, page, url, { ...read, action: 'block', step: 'save', scope: { block }, ref: { branch: body.branch, ...(pr ? { pr } : {}), ...(repo ? { repo: `${repo.org}/${repo.site}` } : {}) }, changes }).catch(() => null);
    return ok({ saved: !read ? changes.length : half ? 0 : kept?.changes?.length || 0, branch: body.branch, ...(pr ? { pr } : {}) }); }
  if (route === 'findings/keep') { const bad = needPage(); if (bad) return bad; const site = siteOf(url, ctx.profiles); const mem = memoryFor(ctx); const raw = Array.isArray(body.findings) ? body.findings.slice(0, 60) : [];
    if (body.from === 'friction') { const list = raw.map(findingOf).filter((f) => !f.error && f.kind === 'friction' && f.source.kind === 'optel' && f.source.id === FRICTION); const left = checkFindings(list);
      if (list.length < raw.length) left.unshift(`${raw.length - list.length} of them are not friction from Optel`); if (left.length) return err(`Those findings do not hold: ${left.slice(0, 3).join('; ')}`, 400);
      await mem.saveFindings(page.id, { site, replace: ['optel'], kinds: ['friction'], sourceIds: [FRICTION], list }); return ok({ kept: list.length }); }
    if (body.from === 'skill') { const e = edsOf(url); const sk = e ? ((await ctx.store.get(skillsKey(e))) || []).find((x) => x.id === String(body.skill || '') && x.kind === 'browser-module') : null; if (!sk) return err('No such evidence skill on this site.', 404);
      const { findings: list, left } = evidenceOf({ findings: raw }, sk, { at: now() }); await mem.saveFindings(page.id, { site, replace: ['skill'], sourceIds: [`${sk.id}@${sk.ref}`], list }); return ok({ kept: list.length, left: left.slice(0, 10) }); }
    return err('Say where the findings come from: friction or an evidence skill.'); }
  // the evidence files the creator attached, read by the model into findings before the run, kept for the page (they take the place of
  // the last files' findings) and shown to pick from: about a dozen ticked (DESIGNER.md, decided 3 and 6). Content files are not read here
  if (route === 'findings/attachments') { const whole = body.site === true ? siteAt(url, ctx.profiles) : null; if (body.site === true && !whole) return err('This page is not on a site Stardust knows.'); const bad = whole ? null : needPage(); if (bad) return bad; if (gated) return err('passcode', 401); if (!ctx.llm) return err('Reading files needs the model (no model key on this server).', 503);
    const refs = (Array.isArray(body.refs) ? body.refs : []).filter((x) => typeof x === 'string' && /^[a-z0-9_-]{4,60}$/i.test(x)).slice(0, 20); const roles = rolesOf(refs, body.refsAs, body.output === 'newpage' ? 'newpage' : 'variants');
    const ev = refs.filter((id) => roles[id] === 'evidence'); if (!ev.length) return ok({ findings: [], picked: [] });
    const pk = await boardPack(ctx, board, ev, 20); if (!pk.refs.length) return err('Those attachments are no longer there.', 404); let text = '';
    // (for the whole site: where each finding is, by its page, block or part; the site's blocks named, as far as its map has them)
    const map = whole ? await ctx.store.get(mapKey(whole.site)).catch(() => null) : null; const ask = whole ? siteEvidenceAsk(Object.keys(map?.where || {}).filter((b) => BLOCK_NAME.test(b) && !/^(section-)?metadata$/.test(b))) : 'Read these attachments into findings.';
    try { const r = await ctx.llm.messages.create({ ...params(ctx, 'stardust.evidence'), system: EVIDENCE_SYSTEM, messages: [{ role: 'user', content: [...pk.content, { type: 'text', text: ask }] }] });
      text = (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(''); } catch (e) { return err(`The files could not be read: ${clip(e?.message || e, 160)}`, 502); }
    let path = '/'; try { path = new URL(url).pathname; } catch {} const list = evidenceFindings(text, pk.refs, { at: now(), page: path, site: !!whole });
    // (an answer no list can be read in is no reading: for a site, whose findings stay for weeks, nothing is changed. The files read again replace
    // their own findings only)
    if (whole && !evidenceList(text)) return err('What the files say could not be read. Try again.', 502);
    // (what was read is answered also when it could not be kept: that is said, since the site's actions then do not have it)
    if (whole) { let unkept = false; await memoryFor(ctx).saveFindings(whole.pid, { site: whole.site, replace: ['attachment', 'audit'], sourceIds: pk.refs.map(sourceOfRef), list }).catch((e) => { unkept = true; console.error('[findings]', e?.message || e); });
      return ok({ findings: list.map((f) => ({ id: f.id, kind: f.kind, says: f.says, strength: f.strength, quote: f.quote, file: f.source.id, where: f.where })), picked: picksOf(list), ...(unkept ? { unkept: true } : {}) }); }
    await memoryFor(ctx).saveFindings(page.id, { site: siteOf(url, ctx.profiles), replace: ['attachment'], list }).catch((e) => console.error('[findings]', e?.message || e));
    return ok({ findings: list.map((f) => ({ id: f.id, kind: f.kind, says: f.says, strength: f.strength, quote: f.quote, file: f.source.id })), picked: picksOf(list) }); }
  // the page's findings as the person's memory keeps them (a run's brief reads them), for the card
  if (route === 'findings' && body.site === true) { const at = siteAt(url, ctx.profiles); if (!at) return err('This page is not on a site Stardust knows.'); try { return ok({ findings: findingsCard(await memoryFor(ctx).findings(at.pid)) }); } catch (e) { console.error('[findings]', e?.message || e); return err('What is known of this site could not be read. Try again.', 503); } }
  if (route === 'findings') { const bad = needPage(); if (bad) return bad; return ok({ findings: findingsCard(await memoryFor(ctx).findings(page.id).catch(() => [])) }); }
  // the audiences an audiences skill sized in the creator's browser: kept as the page's data for the variants (their brief and facts)
  if (route === 'variants/audiences') { const bad = needPage(); if (bad) return bad; const d = audiencesOf(body.data); if (!d) return err('No audiences to keep.');
    await ctx.store.put(`variantsdata:${page.id}${ctx.space ? `:${ctx.space}` : ''}`, d); const fs = await keepFindings(ctx, url, page.id, d); return ok({ ok: true, audiences: d.audiences.length, findings: fs.length }); }
  // the creator's browser answers a run's read of a site behind a login (the relay, engineHost)
  // Stop making: the thread's run, where the engine runs it, aborted; it settles as stopped (engineSettle), keeping what it made so far
  // (an answer made by one call has no run to abort: the comment is marked, and what the call brings after that is not kept, reply's finish)
  if (route === 'engine/stop') { const bad = needPage(); if (bad) return bad;
    if (body.answer === true) { const r = await onThreads(ctx, pid, async (list) => { const x = list.find((y) => y.id === body.threadId); if (!x) return err('unknown thread', 404); if (x.engine?.conv && !x.engine.done) return null; x.halted = now(); delete x.busy;
      // (said in the comment, as a run that is stopped says it: a request with no answer reads as lost after a load)
      if (x.entries.at(-1)?.author === 'designer' || x.entries.at(-1)?.assumed) x.entries.push({ id: mkId('e'), author: 'stardust', text: 'Stopped. Nothing was changed.', at: now(), halt: true }); await saveThreads(ctx, pid, list); return ok({ stopped: true, thread: x }); }); if (r) return r; }
    if (!ctx.engine?.stop) return err('Stardust\'s engine is off on this server.', 409);
    const t = (await loadThreads(ctx, pid)).find((x) => x.id === body.threadId); if (!t) return err('unknown thread', 404); if (!t.engine?.conv || t.engine.done) return ok({ stopped: false, done: true });
    const r = await Promise.resolve(ctx.engine.stop(t.engine.conv)).catch((e) => ({ error: clip(e?.message || e, 200) })); if (r?.error) return err(r.error, 500);
    return r === null ? err('This server cannot stop a run yet: it ends by itself.', 409) : ok({ stopped: !!r }); }
  if (route === 'engine/relay') { if (!ctx.engine?.relay) return err('Stardust\'s engine is off on this server.', 409); const a = { status: body.status, body: typeof body.body === 'string' ? body.body : null, type: body.type };
    const got = await Promise.resolve(ctx.engine.relay(String(body.id || ''), a)).catch(() => false); return ok({ ok: !!got }); }
  // the site's map: read here and kept a day (usage.mjs); for a site behind a login, read by the creator's browser and sent (pages)
  if (route === 'site/read') { const e = edsOf(url); if (!e) return err('This page is not on a site Stardust knows.'); const site = `${e.org}/${e.site}`; const key = mapKey(site);
    // the map as the creator's browser read it (its crawl, in the extension), compact: checked and kept a day for everyone on the site
    if (body.record) { const rec = usageRecordCheck(body.record); if (!rec || !rec.pages) return err('No site map to keep.'); await keepMap(ctx.store, site, rec); return ok({ have: true, pages: rec.pages }); }
    // (asked first whether it is needed: { fresh: true } says the browser should read it, the day's record being older or missing)
    if (body.fresh) { const had = await ctx.store.get(key); return ok(had?.usage && had.where && Date.now() - Date.parse(had.at) < 86400e3 ? { have: true, pages: had.pages } : { need: true }); }
    if (Array.isArray(body.pages)) { const pages = body.pages.filter((x) => sitePath(x?.path) && typeof x.html === 'string').slice(0, 100).map((x) => ({ path: sitePath(x.path), html: x.html.slice(0, 100000) }));
      if (!pages.length) return err('No pages to read.'); const rec = usageRecordOf(pages); // (with the list of the site's pages the page's own reading found, for the person who sent it, never said to be whole)
      await keepMap(ctx.store, site, Array.isArray(body.index) ? { ...rec, index: { ...indexCheck(body.index), by: 'browser' } } : rec, { lists: ctx.ownStore || ctx.store }); return ok({ have: true, pages: rec.pages }); }
    const had = await ctx.store.get(key); if (had?.usage && had.where && Date.now() - Date.parse(had.at) < 86400e3) return ok({ have: true, pages: had.pages });
    const fresh = await siteRecord(ctx.store, url).catch(() => null); return ok(fresh?.pages && fresh.where ? { have: true, pages: fresh.pages } : { need: true }); }
  // The site's pages, to find one by its words (q) or to go through them (from, fifty at a time): from what is kept, nothing read from the site
  if (route === 'site/pages') { const e = edsOf(url); if (!e) return err('This page is not on a site Stardust knows.');
    let kept; try { kept = await siteKept(ctx, `${e.org}/${e.site}`, url); } catch (x) { console.error('[site/pages]', x?.message || x); return err(NOT_KEPT, 503); } const { rows, ...k } = kept.pages;
    const q = clip(typeof body.q === 'string' ? body.q : '', 200).trim(); const from = Math.min(Math.max(0, Math.floor(Number(body.from)) || 0), rows.length); const got = q ? findPages(rows, q) : { rows: rows.slice(from, from + 50), total: rows.length };
    return ok({ pages: got.rows.map(({ path, title, read }) => ({ path, title, read })), total: got.total, ...k, mapped: !!kept.map }); }
  if (route === 'variants/data') { const bad = needPage(); if (bad) return bad; if (gated) return err('passcode', 401); return variantsData(ctx, page, url, body); }
  // the data view the creator's browser read (the extension's background, the key held there: BROWSER.md, step 3), checked and kept as the
  // server's own read is: the page's data for the variants, and its findings
  if (route === 'variants/data/keep') { const bad = needPage(); if (bad) return bad; if (gated) return err('passcode', 401); const src = await sourceOf(ctx, url, body.dataFrom); if (!src) return err('no page');
    const data = dataViewOf(body.data, src); if (!data) return err('No data view to keep.'); await ctx.store.put(`variantsdata:${page.id}${ctx.space ? `:${ctx.space}` : ''}`, data);
    const fs = await keepFindings(ctx, url, page.id, data); return ok({ data, findings: fs.length }); }
  if (route === 'variants/make') { const bad = needPage(); if (bad) return bad; if (gated) return err('passcode', 401); return variantsMake(ctx, page, { ...body, board }); }
  // the page's sets of variants: this space's, then the ones shared from other spaces (their unfinished looks and blocks, before any code)
  if (route === 'variants') { const bad = needPage(); if (bad) return bad; await setsDue(ctx, page).catch((e) => console.error('[sets]', e?.message || e)); const own = ((await ctx.store.get(varKey(ctx, pid))) || []).map(({ doc, ...st }) => st);
    const others = ((await ctx.store.get(sharedKey(pid))) || []).filter((x) => x && !own.some((o) => o.id === x.id) && (x.space || '') !== (ctx.space || '')).map(({ space, ...st }) => ({ ...st, fromOthers: true }));
    return ok({ sets: [...own, ...others].sort((a, b) => String(a.at).localeCompare(String(b.at))) }); }
  // a set shared (or no longer): anyone with Stardust on its pages, in any space, sees it on this canvas and its new pieces drawn on its pages
  if (route === 'variants/share') { const bad = needPage(); if (bad) return bad; if (gated) return err('passcode', 401); const sets = (await ctx.store.get(varKey(ctx, pid))) || []; const set = sets.find((x) => x.id === body.setId); if (!set) return err('no such set of variants', 404);
    set.shared = !!body.shared; if (set.shared) { set.sharedBy = clip(ctx.user?.name || ctx.user?.email || '', 80); set.sharedAt = now(); } await ctx.store.put(varKey(ctx, pid), sets); await shareSync(ctx, pid, url, set);
    return ok({ sets: sets.map(({ doc, ...st }) => st) }); }
  // a look at the variants as written (the overlay's pictures of each frame): the same conversation fixes what is off, once
  if (route === 'variants/review') { const bad = needPage(); if (bad) return bad; if (gated) return err('passcode', 401); return variantsReview(ctx, page, body); }
  // what was measured of a set's drafts beside the page, at the end of its run: a promise of its words that is not so, a change nobody would
  // see. Kept on each draft, for its card
  if (route === 'variants/told') { const bad = needPage(); if (bad) return bad; const sets = (await ctx.store.get(varKey(ctx, pid))) || []; const set = sets.find((x) => x.id === body.setId); if (!set) return err('no such set of variants', 404);
    const dev = (x) => (x === 'phone' ? 'phone' : 'desktop'); const by = body.told && typeof body.told === 'object' ? body.told : {};
    for (const v of set.variants) { if (!(v.slug in by)) continue; const t = by[v.slug]; const not = (Array.isArray(t?.not) ? t.not : []).slice(0, 4).map((x) => ({ says: clip(x?.says, 80), now: clip(x?.now, 160), dev: dev(x?.dev) })).filter((x) => x.says && x.now);
      if (not.length || t?.near) v.told = { not, ...(t.near ? { near: dev(t.near) } : {}) }; else delete v.told; }
    await ctx.store.put(varKey(ctx, pid), sets); return ok({ set: set.id }); }
  // The canvas's gate: what a draft drew still broken after its review is taken back (revertVariant), each with why; the set's pieces follow
  // what its variants still use. Drafts only (a variant saved to DA is the creator's).
  if (route === 'variants/revert') { const bad = needPage(); if (bad) return bad; const sets = (await ctx.store.get(varKey(ctx, pid))) || []; const set = sets.find((x) => x.id === body.setId); if (!set) return err('no such set of variants', 404);
    const threads = await loadThreads(ctx, pid); const t = threads.find((x) => x.id === set.threadId); if (!t) return err('That set has no thread.', 404); const done = [];
    let original = null; const own = async () => (original ??= ((set.doc?.ownPlain ? sectionsOf(set.doc.ownPlain) : await pageSections(set.doc?.url || url, set.doc?.path || new URL(url).pathname)) || []));
    const taken = []; // what the gate took back, each with its why: the record's changes (a fact about that piece, in that draft)
    for (const r of (Array.isArray(body.reverts) ? body.reverts : []).slice(0, 12)) { const v = set.variants.find((x) => x.slug === r?.slug); if (!v || !v.draft) continue;
      const e = [...t.entries].reverse().find((x) => x.variant?.slug === v.slug && !x.variant.replacedBy); if (!e) continue;
      const looks = (Array.isArray(r.looks) ? r.looks : []).filter((l) => BLOCK_NAME.test(l?.block || '') && /^[a-z0-9-]{1,60}$/.test(l?.class || '')); const blocks = (Array.isArray(r.blocks) ? r.blocks : []).filter((b) => BLOCK_NAME.test(b || ''));
      const sections = (Array.isArray(r.sections) ? r.sections : []).filter(Number.isInteger); if (!looks.length && !blocks.length && !sections.length) continue;
      const rv = revertVariant(e.variant.html, { looks, blocks, sections, plan: e.variant.plan, from: e.variant.from, changed: Array.isArray(e.variant.changed) ? [...e.variant.changed] : null, original: sections.length ? await own() : [] }); if (!rv.done.length) continue;
      // (a section given back comes from the page's own document as it was sent or read: the variant's document is mended and read again as any
      // document of sections is, and one the reader does not pass stays as it was)
      const back = docMended(sitePictures(rv.html, set.doc?.url || url)); if (docFinding(back.html)) continue;
      const why = (Array.isArray(r.why) ? r.why : []).map((x) => clip(x, 300)).filter(Boolean).slice(0, 6);
      e.variant.html = back.html; e.variant.looks = (e.variant.looks || []).filter((l) => !rv.gone.has(`${l.block} ${l.class}`)); e.variant.blocks = (e.variant.blocks || []).filter((b) => !rv.blocks.includes(b));
      e.variant.reverted = [...(e.variant.reverted || []), ...rv.done.map((d, i) => `${d}${why[i] || why[0] ? `: ${why[i] || why[0]}` : ''}`)].slice(-12);
      if (rv.from) e.variant.from = rv.from; if (rv.changed) { e.variant.changed = rv.changed; v.changed = rv.changed; } e.variant.drawn = drawnOf(e.variant.html); v.drawn = e.variant.drawn; v.looks = e.variant.looks; v.blocks = e.variant.blocks; v.reverted = e.variant.reverted; if (rv.from) v.from = rv.from; done.push(...rv.done.map((d) => `${v.slug}: ${d}`));
      const why0 = why.join('; ') || 'still broken after looking'; const name = v.title || v.slug;
      for (const l of looks.filter((x) => rv.gone.has(`${x.block} ${x.class}`))) taken.push({ ...lookChange(l), what: `the ${l.class} look of ${l.block}, in ${name}`, status: 'taken-back', why: why0 });
      for (const b of blocks.filter((x) => rv.blocks.includes(x))) taken.push({ ...blockChange({ name: b }), what: `the new block ${b}, in ${name}`, status: 'taken-back', why: why0 });
      if (sections.length && rv.done.some((d) => /section/i.test(d))) taken.push({ what: `${name}: section${sections.length === 1 ? '' : 's'} ${sections.map((n) => n + 1).join(', ')} given back to the page's own`, kind: 'page', status: 'taken-back', why: why0 }); }
    if (done.length) { t.entries.push({ id: mkId('e'), author: 'stardust', text: `Taken back, as still broken after looking: ${done.join('; ')}.`, at: now(), reverted: done }); await saveThreads(ctx, pid, threads);
      set.made = usedMade(variantsMade(t.entries), set.variants); await ctx.store.put(varKey(ctx, pid), sets);
      await keepRecord(ctx, page, url, { action: 'variants', step: 'gate', intent: set.intent?.id, ref: { set: set.id, thread: t.id }, changes: taken }); }
    return ok({ sets: sets.map(({ doc, ...st }) => st), done }); }
  // a draft duplicated (the board's Duplicate): the same document under a slug of its own, in the same set (a sibling of the one it copies)
  // what was taken away here in the last week, and one of them put back where it was (removed.mjs)
  if (route === 'removed' || route === 'removed/back') { const bad = needPage(); if (bad) return bad; if (gated) return err('passcode', 401); const key = removedKey(pid, ctx.space); const list = await removedOf(ctx.store, key);
    if (route === 'removed') return ok({ removed: removedSaid(list) });
    const x = list.find((y) => y.id === body.id); if (!x) return err('It is not kept any more: a draft can be put back for a week.', 404);
    if (x.kind === 'page') { const r = await onThreads(ctx, pid, async (threads) => { if (!threads.some((y) => y.id === x.thread.id)) { GONE.delete(x.thread.id); threads.splice(Math.min(x.i, threads.length), 0, x.thread); await saveThreads(ctx, pid, threads); } return ok({ thread: x.thread }); });
      // (its new blocks are in the site's list again, and its changes in the versions that had them)
      if (x.onSite?.length) await siteEdit(ctx, url, (l) => [...l, ...x.onSite.filter((c) => !l.some((y) => y.proposalId === c.proposalId))]);
      if (x.inViews?.length) { const views = await loadViews(ctx, pid); for (const o of x.inViews) { const v = views.find((y) => y.id === o.id); if (v) v.patches = [...(v.patches || []), ...o.patches.filter((p) => !(v.patches || []).some((y) => y.id === p.id))]; } await saveViews(ctx, pid, views); }
      const np = [...x.thread.entries].reverse().find((y) => y.newPage && !y.newPage.replacedBy)?.newPage; if (np && !np.written) await keepStatus(ctx, page, url, { action: 'new-page', step: 'show', scope: { path: np.path, from: pathOf(url) }, ref: { thread: x.thread.id }, changes: [{ on: `page:${np.path}`, what: `the new page ${np.path}`, kind: 'page', status: 'made' }] }).catch(() => null);
      return ok({ ...r.body, removed: removedSaid(await dropRemoved(ctx.store, key, x.id)) }); }
    const sets = (await ctx.store.get(varKey(ctx, pid))) || []; let set = sets.find((y) => y.id === x.set.id); if (!set) { set = { ...x.set, variants: [] }; sets.push(set); }
    if (set.variants.some((v) => v.slug === x.variant.slug)) return err('A newer draft has its name on the board. Take that one away first, then put this one back.', 409);
    { set.variants.splice(Math.min(x.i, set.variants.length), 0, x.variant); await ctx.store.put(varKey(ctx, pid), sets);
      await keepStatus(ctx, page, url, { action: 'variants', step: 'show', intent: set.intent?.id, ref: { set: set.id, thread: set.threadId }, changes: [{ ...variantChange(x.variant), status: 'made' }] }).catch(() => null); }
    return ok({ sets: sets.map(({ doc, ...st }) => st), id: `variant:${x.variant.path}`, removed: removedSaid(await dropRemoved(ctx.store, key, x.id)) }); }
  if (route === 'variants/duplicate' || route === 'variants/remove') { const bad = needPage(); if (bad) return bad; if (gated) return err('passcode', 401); const sets = (await ctx.store.get(varKey(ctx, pid))) || []; const set = sets.find((x) => x.id === body.setId); if (!set) return err('no such set of variants', 404);
    const v = set.variants.find((x) => x.slug === body.slug); if (!v) return err('no such variant', 404); if (!v.draft) return err('It is written to DA: it stays there.', 409);
    // a draft taken off the board (Delete): out of its set; its document stays in the run's thread
    // (recorded as discarded: a fact about that draft, never a dislike of its kind; why only in the creator's own words, when they give them)
    if (route === 'variants/remove') { let back = `variant:${set.id}:${v.slug}`; const { variants: all, ...bare } = set;
      // (two drafts of one name can both be kept: each by an id of its own)
      { const ids = new Set((await removedOf(ctx.store, removedKey(pid, ctx.space)).catch(() => [])).map((x) => x.id)); const id = back; for (let k = 2; ids.has(back) && k < 40; k += 1) back = `${id}:${k}`; }
      await keepRemoved(ctx.store, removedKey(pid, ctx.space), { id: back, kind: 'variant', title: clip(v.title || v.name || v.slug, 120), i: all.indexOf(v), variant: v, set: bare }).catch((er) => { back = null; console.error('[removed]', er?.message || er); });
      set.variants = set.variants.filter((x) => x !== v); await ctx.store.put(varKey(ctx, pid), sets);
      await keepStatus(ctx, page, url, { action: 'variants', step: 'discard', intent: set.intent?.id, ref: { set: set.id, thread: set.threadId }, changes: [{ ...variantChange(v), why: words(clip(body.why, 300), 40), status: 'discarded' }] });
      return ok({ sets: sets.map(({ doc, ...st }) => st), back }); }
    const threads = await loadThreads(ctx, pid); const t = threads.find((x) => x.id === set.threadId); const e = t && [...t.entries].reverse().find((x) => x.variant?.slug === v.slug && !x.variant.replacedBy); if (!e) return err('Its document is not there any more.', 404);
    const taken = new Set([...set.variants.map((x) => x.slug), ...t.entries.map((x) => x.variant?.slug).filter(Boolean)]); /* (a copy taken away and put back later finds its own name and document) */ let slug = `${v.slug}-copy`.slice(0, 40); for (let k = 2; taken.has(slug) && k < 100; k += 1) slug = `${v.slug.slice(0, 33)}-copy-${k}`;
    const path = v.path.replace(/[^/]+$/, slug); const nv = { ...e.variant, slug, path, title: `${v.title || v.slug} (copy)`, callId: mkId('c') }; delete nv.replacedBy;
    t.entries.push({ id: mkId('e'), author: 'stardust', text: `${nv.title}: a copy of ${v.slug}.`, at: now(), variant: nv, node: `variant:${path}`, from: e.from || null }); await saveThreads(ctx, pid, threads);
    set.variants.push({ ...(({ html, callId, plan, ...x }) => x)(nv), draft: true }); await ctx.store.put(varKey(ctx, pid), sets); return ok({ sets: sets.map(({ doc, ...st }) => st), slug, path }); }
  // the one optional tap after a draft is taken off the board: why (not-my-taste: a counterexample of its looks; not-now, broken: said, nothing
  // learned of taste). Its record says why in those words; a discard without it stays a fact about that draft only
  if (route === 'variants/why') { const bad = needPage(); if (bad) return bad; const sets = (await ctx.store.get(varKey(ctx, pid))) || []; const set = sets.find((x) => x.id === body.setId); if (!set) return err('no such set of variants', 404);
    const why = ['not-my-taste', 'not-now', 'broken'].includes(body.why) ? body.why : null; if (!why) return err('Why is one of: not-my-taste, not-now, broken.');
    const { variant, looks } = await variantLooks(ctx, pid, set, String(body.slug || '')); if (!variant) return err('no such variant', 404); if (set.variants.some((x) => x.slug === variant.slug)) return err('It is still on the board.', 409);
    await keepRecord(ctx, page, url, { action: 'variants', step: 'discard', intent: set.intent?.id, ref: { set: set.id, thread: set.threadId }, changes: [{ ...variantChange(variant), status: 'discarded', why: { 'not-my-taste': 'not my taste', 'not-now': 'not now', broken: 'it was broken' }[why] }] });
    if (why === 'not-my-taste') for (const l of looks) await keepSignals(ctx, `not-my-taste:${set.id}:${variant.slug}:${l.class}:`, signalsOf({ traits: traitsOfCss(l.css), source: 'not-my-taste', ref: `${set.id}:${variant.slug}:${l.class}`, polarity: -1, block: l.block, site: siteOf(url, ctx.profiles), page: pid }));
    return ok({ why, looks: looks.length }); }
  if (route === 'variants/written') { const bad = needPage(); if (bad) return bad; const sets = (await ctx.store.get(varKey(ctx, pid))) || []; const set = sets.find((x) => x.id === body.setId); if (!set) return err('no such set of variants', 404);
    const drafts = new Set(set.variants.filter((v) => v.draft).map((v) => v.path)); // to record the ones this call saves
    // saved: no longer a draft; who wrote it (the extension's background with the person's tokens, or this server), its code's branch and
    // pull request for the site's code owner
    const via = body.via === 'browser' ? 'browser' : 'server';
    // (where: only an address on this request's own site, at the variant's own path, a branch named as Stardust's, a pull request of the
    // site's repository; anything else is refused, and nothing of the call is recorded)
    const urls = body.urls && typeof body.urls === 'object' ? body.urls : {}; const here = edsOf(url);
    for (const v of set.variants) if (urls[v.path] != null && !writtenAt(url, urls[v.path], v.path)) return err(`That is not where ${clip(v.path, 200)} is on this page's site: nothing was recorded.`, 400);
    if (body.branch != null && body.branch !== '' && !(here && typeof body.branch === 'string' && OWN_BRANCH.test(body.branch))) return err('That is not a branch Stardust makes on this page\'s site: nothing was recorded.', 400);
    if (body.pr != null && body.pr !== '' && !ownPull(url, body.pr)) return err('That is not a pull request of this page\'s site: nothing was recorded.', 400);
    const ver = set.output === 'changed-page' && body.version != null ? versionAt(url, body.version, set.variants[0]) : null;
    if (set.output === 'changed-page' && body.version != null && !ver) return err('That is not where a version of this page is kept on its site: nothing was recorded.', 400);
    for (const v of set.variants) if (typeof urls[v.path] === 'string') { if (v.url !== urls[v.path]) v.savedAt = now(); v.url = urls[v.path]; v.via = via; delete v.draft; }
    if (typeof body.branch === 'string' && body.branch) { set.branch = body.branch; set.codeVia = via; } if (typeof body.pr === 'string' && body.pr) set.pr = body.pr; if (here) set.site = `${here.org}/${here.site}`;
    // a changed page saved as a version of the page (its sl-* branch and DA folder): the set keeps where, and the page's versions list it
    if (ver) { const v = set.variants[0]; if (v) { if (v.url !== ver.url) v.savedAt = now(); v.url = ver.url; v.via = via; delete v.draft; if (body.preview === false) v.preview = false; else delete v.preview; } set.version = { ...ver, via, at: now() };
      const views = await loadViews(ctx, pid); const was = views.find((x) => x.kind === 'changed' && x.setId === set.id);
      const view = was || { id: mkId('v'), kind: 'changed', setId: set.id, name: clip(body.version.name || v?.title || 'A changed page', 60), patches: [] };
      Object.assign(view, { at: now(), eds: { status: 'done', url: ver.url, slug: ver.slug, branch: ver.branch, at: now(), save: mkId('s') } });
      if (!was) views.push(view); await saveViews(ctx, pid, views); }
    await ctx.store.put(varKey(ctx, pid), sets); const site = edsOf(url); if (site) for (const v of set.variants) await ctx.store.put(ofKey(site, v.path, ctx.space), variantRecord(url, set, v)); if (set.shared) await shareSync(ctx, pid, url, set);
    // saved: the drafts this call wrote to DA, and, when it says their code was written (code: true, Save code), the set's looks and blocks
    const saved = [...set.variants.filter((v) => drafts.has(v.path) && !v.draft).map((v) => ({ ...variantChange(v), why: '', status: 'saved' })),
      ...(body.code === true ? [...(set.made?.looks || []).map(lookChange), ...(set.made?.blocks || []).map(blockChange)].map((c) => ({ ...c, status: 'saved', why: set.branch ? `its code on ${set.branch}` : '' })) : [])];
    await keepStatus(ctx, page, url, { ...(body.code === true ? readAt(body.ago) : null), action: set.output === 'changed-page' ? 'changed-page' : 'variants', step: 'save', intent: set.intent?.id, ref: { set: set.id, thread: set.threadId },
      changes: ver ? saved.map((c) => ({ ...c, why: c.why || `a version of the page, on ${ver.branch}` })) : saved });
    // a choice between variants (one saved out of several) says something of the person's taste: the looks of the one they saved
    if (set.variants.length > 1 && !ver) for (const v of set.variants.filter((x) => drafts.has(x.path) && !x.draft)) { const { looks } = await variantLooks(ctx, pid, set, v.slug);
      for (const l of looks) await keepSignals(ctx, `choice:${set.id}:${v.slug}:${l.class}:`, signalsOf({ traits: traitsOfCss(l.css), source: 'choice', ref: `${set.id}:${v.slug}:${l.class}`, block: l.block, site: siteOf(url, ctx.profiles), page: pid })); }
    return ok({ sets, ...(ver ? { views: await loadViews(ctx, pid) } : {}) }); }
  // a variant's document as made (its last version), with what it is and the pieces made for it: a draft is drawn from it, and saved from it.
  // This space's sets, or one shared from another space (read from that space's thread)
  if (route === 'variants/doc') { const bad = needPage(); if (bad) return bad; const own = (await ctx.store.get(varKey(ctx, pid))) || []; let set = own.find((x) => x.id === body.setId); let space = ctx.space || '';
    if (!set) { set = ((await ctx.store.get(sharedKey(pid))) || []).find((x) => x?.id === body.setId); space = set?.space || ''; } if (!set) return err('no such set of variants', 404);
    const v = (set.variants || []).find((x) => x.slug === String(body.slug || '')); if (!v) return err('no such variant', 404);
    const th = (await loadThreads({ ...ctx, space }, pid)).find((x) => x.id === set.threadId); const e = [...(th?.entries || [])].reverse().find((x) => x.variant?.slug === v.slug && !x.variant.replacedBy);
    if (!e?.variant?.html) return err('That variant\'s document is not there any more.', 404);
    return ok({ variant: v, html: keptOut(e.variant.html), made: usedMade(set.made || { looks: [], blocks: [] }, [v]) }); }
  // a variant's own page: why it is there (its intent, the facts it rests on, the rules it bends)
  // (this space's record, else the one of a set shared from another space)
  if (route === 'variants/explain') { const site = edsOf(url); if (!site) return ok({ variant: null }); let path = ''; try { path = new URL(url).pathname.replace(/\/$/, ''); } catch {}
    return ok({ variant: (await ctx.store.get(ofKey(site, path, ctx.space))) || (await ctx.store.get(`${ofKey(site, path, '')}::shared`)) || null }); }
  if (route === 'page/review') { const bad = needPage(); if (bad) return bad; if (gated) return err('passcode', 401); return newPageReview(ctx, page, body); }
  if (route === 'page/change') { const bad = needPage(); if (bad) return bad; if (gated) return err('passcode', 401); return newPageChange(ctx, page, { ...body, board }); }
  if (route === 'page/new') { const bad = needPage(); if (bad) return bad; if (gated) return err('passcode', 401); return newPage(ctx, page, { ...body, board }); }
  // a new page is a draft until the creator saves it: its thread keeps it (its document, its attached images, its new blocks with their
  // files), drawn on the page it was started from (?sl-np=<thread>) and written on request (pages/write); its writing is recorded here
  if (route === 'page/draft') { const bad = needPage(); if (bad) return bad; const np = await newPageOf(ctx, pid, body.threadId); if (!np) return err('That new page is not there any more.', 404);
    // (its blocks: the ones its run made and the ones another draft made, each with the files a save writes; missing: blocks it uses whose
    // code Stardust no longer holds and the site does not have: such a page is not saved)
    const { html, ...rest } = np.e.newPage; const more = await newPageEarlier(ctx, url, np.e); return ok({ threadId: np.t.id, ...rest, html: keptOut(html), blocks: [...newPageBlocks(np.t, np.e), ...more.blocks], ...(more.missing.length ? { missing: more.missing } : {}) }); }
  if (route === 'page/written') { const bad = needPage(); if (bad) return bad; if (!/^https:\/\/[^\s"'<>]{4,600}$/.test(String(body.href || ''))) return err('Where the page was written: its address (href).');
    const threads = await loadThreads(ctx, pid); const np = newPageIn(threads, body.threadId); if (!np) return err('That new page is not there any more.', 404);
    // (preview: false, its document is written and its preview did not come: kept with it)
    // (only at the path this server planned the new page at, on this request's own site; its branch one named as Stardust's)
    if (!writtenAt(url, body.href, np.e.newPage.path)) return err(`That is not where the new page ${clip(np.e.newPage.path, 200)} is on this page's site: nothing was recorded.`, 400);
    if (body.branch != null && body.branch !== '' && !(typeof body.branch === 'string' && OWN_BRANCH.test(body.branch))) return err('That is not a branch Stardust makes on this page\'s site: nothing was recorded.', 400);
    { const here = edsOf(url); np.e.newPage.written = { url: String(body.href), ...(typeof body.branch === 'string' && body.branch ? { branch: body.branch } : {}), site: `${here.org}/${here.site}`, via: body.via === 'browser' ? 'browser' : 'server', at: now(), ...(body.preview === false ? { preview: false } : {}) }; } await saveThreads(ctx, pid, threads);
    // saved: the page (written to DA), and its new blocks when their branch was written
    const p0 = np.e.newPage.path; await keepStatus(ctx, page, url, { action: 'new-page', step: 'save', scope: { path: p0, from: pathOf(url) }, ref: { thread: np.t.id },
      changes: [{ on: `page:${p0}`, what: `the new page ${p0}${np.e.newPage.title ? `, "${np.e.newPage.title}"` : ''}`, kind: 'page', status: 'saved' }, ...(np.e.newPage.written.branch ? (np.e.newPage.blocks || []).map((b) => ({ ...blockChange({ name: b }), what: '', status: 'saved', why: `its code on ${np.e.newPage.written.branch}` })) : [])] });
    return ok({ threadId: np.t.id, written: np.e.newPage.written }); }
  if (route === 'impact') { const bad = needPage(); if (bad) return bad; if (gated) return err('passcode', 401); return busy(ctx, pid, body.threadId, 'optel', await impact(ctx, page, body)); }
  if (route === 'fix') { const bad = needPage(); if (bad) return bad; if (gated) return err('passcode', 401);
    if (!page.data?.catalog) return ok({ needsAgent: true });
    if (!ctx.llm) return err('Redesign needs the model (no model key on this server).', 503); if (!body.read?.issues) return err('Read the page\'s real usage data first.');
    const [threads, decisions] = await Promise.all([loadThreads(ctx, pid), loadDecisions(ctx, pid)]);
    // (step 11) the kept issues as the page's findings, the run's purpose a chosen intent on them, what it made a record: as every output keeps them
    const site = siteOf(url, ctx.profiles); const path = pathOf(url); const mem = memoryFor(ctx); const fs = issuesAsFindings(body.read.issues, { path, site }); const it = fs.length ? fixIntent(fs, { pid, path, site }) : null;
    try { await mem.saveFindings(pid, { site, replace: ['optel'], kinds: ['friction'], sourceIds: [FIX_SOURCE], list: fs });
      if (it && !it.error) { await mem.saveIntent(pid, it, { site }); await keepRecord(ctx, page, url, { action: 'intent', step: 'chosen', intent: it.id, says: it.says, findings: it.rests, changes: [] }); } } catch (e) { console.error('[fix]', e?.message || e); }
    const run = fixRun(ctx, page, { read: body.read, id: mkId('rd'), threads, decisions });
    return { stream: (async function* () { for await (const ev of run.stream) { yield ev;
      if (ev.type === 'done' && ev.sections) await keepRecord(ctx, page, url, { action: 'changed-page', step: 'run', ...(it && !it.error ? { intent: it.id, findings: it.rests } : {}), ref: { set: ev.id },
        changes: [{ on: `page:${path || '/'}`, what: `Fix the page: the page redesigned in its own design for ${fs.length} issue${fs.length === 1 ? '' : 's'} (${ev.sections} sections)`, kind: 'page', status: 'made', ...(it && !it.error ? { intent: it.id, cites: it.rests } : {}) }] }); } })() }; }
  // Redesign from a direction (a prepared run, replayed): the direction the creator gives is kept as a stated intent for the page, with its record
  if (route === 'direct/intent') { const bad = needPage(); if (bad) return bad; const says = words(clip(body.says, 600), 80); if (says.length < 3) return err('Say the direction in a few words.');
    const site = siteOf(url, ctx.profiles); const it = intentOf({ id: intentId('direction', pid, says.toLowerCase()), says, reach: 'page', where: { site: site || undefined, page: pathOf(url) }, rests: [], source: 'stated', status: 'chosen' }); if (it.error) return err(it.error);
    await memoryFor(ctx).saveIntent(pid, it, { site }).catch((e) => console.error('[direct]', e?.message || e)); await keepRecord(ctx, page, url, { action: 'intent', step: 'chosen', intent: it.id, says: it.says, changes: [] });
    return ok({ intent: it }); }
  // a redesign kept as a view: Original ↔ Redesign N, switched in place
  // versions (the overlay's Versions menu): named snapshots of which changes are on (and the redesign under them), saved as new or over the one
  // they came from; the work in progress is kept as one Unsaved entry when the designer opens another version. A new version is named by Stardust.
  if (route === 'views/save') { const bad = needPage(); if (bad) return bad; const views = await loadViews(ctx, pid);
    const { patches, error: refused } = keptPatches(body.patches, [...heldParts(await loadThreads(ctx, pid)), ...(await siteChanges(ctx, url)).flatMap((c) => c.ops || []), ...views.flatMap((x) => (x.patches || []).flatMap((y) => y.ops || []))]); if (refused) return err(`This version cannot be kept: ${refused}.`, 400);
    const runId = body.runId ? clip(body.runId, 80) : null;
    if (body.kind === 'unsaved') { let u = views.find((x) => x.kind === 'unsaved'); if (!u) { u = { id: mkId('v'), kind: 'unsaved', name: 'Unsaved' }; views.unshift(u); } Object.assign(u, { at: now(), patches, runId, base: body.base ? clip(body.base, 60) : null }); await saveViews(ctx, pid, views); return ok({ views, view: u }); }
    let v = body.viewId && views.find((x) => x.id === body.viewId && x.kind !== 'unsaved' && x.kind !== 'changed'); // (a changed page's version is its own: saving over it makes a new one)
    if (v) Object.assign(v, { at: now(), patches, runId: runId || v.runId || null }); else { v = { id: mkId('v'), kind: 'version', name: clip(body.name, 60) || await versionName(ctx, pid, patches, views), at: now(), patches, runId }; views.push(v); }
    const kept = views.filter((x) => x.kind !== 'unsaved'); await saveViews(ctx, pid, kept);
    // a version saved on a block's board keeps its looks and blocks (saving it writes the block's code): saved, once
    const ids = new Set(patches.map((x) => x.id)); const inV = (await loadThreads(ctx, pid)).filter((t) => !t.variants && !t.newPage).flatMap((t) => t.entries.filter((e) => e.proposal && ids.has(e.proposal.id) && (e.node?.startsWith('look:') || e.proposal.block)));
    if (inV.length) { const known = new Set(fold(await siteRecords(ctx, page, url)).map((c) => c.on)); const list = canvasMade(inV).filter((c) => known.has(c.on)).map((c) => ({ ...c, what: '', status: 'saved', why: `kept in the version "${v.name}"` }));
      if (list.length) await keepStatus(ctx, page, url, { action: 'block', step: 'save', scope: { block: list[0].block }, changes: list }); }
    return ok({ views: kept, view: v }); }
  if (route === 'views/rename') { const bad = needPage(); if (bad) return bad; const views = await loadViews(ctx, pid); const v = views.find((x) => x.id === body.viewId); if (!v) return err('no such version', 404);
    v.name = clip(String(body.name || '').trim(), 60) || v.name; await saveViews(ctx, pid, views); return ok({ views, view: v }); }
  if (route === 'views/redesign') { const bad = needPage(); if (bad) return bad; const views = await loadViews(ctx, pid);
    const { patches, error: refused } = keptPatches(body.patches, [...heldParts(await loadThreads(ctx, pid)), ...(await siteChanges(ctx, url)).flatMap((c) => c.ops || []), ...views.flatMap((x) => (x.patches || []).flatMap((y) => y.ops || []))]); if (refused) return err(`This version cannot be kept: ${refused}.`, 400);
    const v = { id: mkId('v'), kind: 'redesign', runId: String(body.runId || ''), name: `Redesign ${views.filter((x) => x.kind === 'redesign').length + 1}`, fixes: body.fixes || 0, ms: body.ms || 0, at: now(),
      // the changes the designer kept stay on over the redesign
      patches };
    views.push(v); await saveViews(ctx, pid, views); return ok({ views, view: v }); }
  if (route === 'thread/add') { const bad = needPage(); if (bad) return bad; const threads = await loadThreads(ctx, pid); const t = threads.find((x) => x.id === body.threadId); if (!t) return err('unknown thread', 404);
    for (const e of (body.entries || []).slice(0, 4)) t.entries.push({ id: mkId('e'), author: e.author === 'optel' ? 'optel' : 'stardust', kind: e.kind || null, text: clip(e.text, 400), basis: e.basis || null, at: now() });
    if (body.projected) t.projected = body.projected; await saveThreads(ctx, pid, threads); if ((body.entries || []).some((e) => e?.kind === 'hand')) await noteHand(ctx, page, url); return ok({ thread: t }); }
  return err('no such api', 404);
  }
}
// the handler with no sign-in and no modules: what the tests and a plain local server use
export const handle = createHandler();

// The designer's screen at the moment of the request (from the extension): the picture plus what the picture alone does not say.
function withScreen(text, screen) {
  if (!screen?.image || typeof screen.image !== 'string' || screen.image.length > 3_000_000) return text;
  const v = screen.viewport || {}; const t = screen.target; const fixed = (screen.fixed || []).slice(0, 4);
  const note = [`The designer's screen right now is attached: a ${v.w}×${v.h} CSS px window, scrolled ${v.scrollY || 0} px down the page (the screenshot may be scaled).`,
    t ? `The element this thread is about is on that screen at x ${t.x}, y ${t.y}, ${t.w}×${t.h} px.` : 'The element this thread is about is not on the screen right now.',
    fixed.length ? `Fixed over the page on that screen: ${fixed.map((f) => `${f.what} from y ${f.top} to ${f.bottom}`).join('; ')}.` : '',
    ...(screen.ui || []).slice(0, 5).map((u) => { const at = `x ${u.x}, y ${u.y}, ${u.w}×${u.h}`; const what = u.kind === 'card' ? 'this comment card' : u.kind === 'toolbar' ? 'the Stardust toolbar' : 'a Stardust panel';
      return u.filledSecondsAgo != null ? `The area of ${what} (${at}) shows the page as it was ${u.filledSecondsAgo} s ago, before the card opened${u.changedSince ? ', and before the latest change on the page' : ''}: the card itself is not drawn.` : `The flat grey box at ${at} is ${what}, blanked out: not part of the page, and what is under it is not shown.`; }),
    (screen.ui || []).length ? 'Coloured washes over sections, if any, are Real Usage Data\'s markers, not the page\'s design.' : '',
    '"The visible part of the screen" means this window, minus whatever is fixed over it (a cookie banner, a sticky bar).'].filter(Boolean).join(' ');
  return [{ type: 'image', source: { type: 'base64', media_type: screen.mediaType === 'image/png' ? 'image/png' : 'image/jpeg', data: screen.image } }, { type: 'text', text: `${note}\n\n${text}` }];
}

// A designer's reply in a thread → streamed events, then a {type:'result'} with the stored entries.
// an answer still being written is marked on its thread (the servers write it to the end even if the page goes away), so a page
// reloaded meanwhile shows it coming and picks it up when it lands
async function busy(ctx, pid, threadId, agent, r) { if (!r?.stream) return r;
  const mark = (on) => onThreads(ctx, pid, async (threads) => { const t = threads.find((x) => x.id === threadId); if (!t || (!on && !t.busy)) return;
    if (on) t.busy = { at: now(), agent: ['optel', 'stardust'].includes(agent) ? agent : null }; else delete t.busy; await saveThreads(ctx, pid, threads); });
  await mark(true); return { stream: (async function* () { try { yield* r.stream; } finally { await mark(false).catch(() => {}); } })() }; }

// once the answer is in, the thread's record is rewritten (memory.mjs), after the stream: the designer never waits for it.
// The job is the response's: both hosts keep it until it has ended, and Node logs its failure.
// On a block's board (canvas: the block, or a new block's), what the reply made is the block action's record too: its looks (a new block's
// directions) and its blocks, each a draft until a version keeps it, in the words the thread's record gives them (no second model call);
// what the person prefers or ruled out stays in the thread's record.
const canvasOf = (body) => { const r = body?.reach; if (r?.newBlock && typeof r.newBlock === 'object') return { block: typeof r.newBlock.name === 'string' && /^[a-z0-9-]{1,60}$/.test(r.newBlock.name) ? r.newBlock.name : null };
  return typeof r?.canvas === 'string' && /^[a-z0-9-]{1,60}$/.test(r.canvas) ? { block: r.canvas } : null; };
function remembered(ctx, page, url, threadId, r, { canvas = null } = {}) { if (!r?.stream) return r; let done; const job = new Promise((res) => { done = res; }); const pid = page.id; const site = siteOf(url, ctx.profiles);
  const mem = memoryFor(ctx); // this request's: the person and space the reply was asked in, whatever requests arrive meanwhile
  const write = async () => { const [threads, views] = await Promise.all([loadThreads(ctx, pid), loadViews(ctx, pid)]); const t = threads.find((x) => x.id === threadId);
    const rec = await remember(ctx, { keep: (x) => mem.saveDecision(pid, { site, rec: x }), thread: t, views }).catch((e) => { console.error('[memory]', threadId, e?.message || e); return null; });
    if (rec && site) await mem.notePage(site, { pid, url: clip(url, 400), name: clip(page.name, 120) });
    if (canvas && t) { const last = t.entries.findLastIndex((e) => e.author === 'designer'); const fresh = t.entries.slice(last + 1); const byId = new Map((rec?.changes || []).map((c) => [c.proposal, c]));
      const said = (on) => byId.get(fresh.find((e) => e.proposal && (e.node === on || `block:${e.proposal.block?.name}` === on))?.proposal.id);
      // (a block output's run: each change answers the thread's intent, with the kind and citations its plan gave)
      const plans = fresh.filter((e) => e.plan).map((e) => e.plan); const planOfC = (c) => plans.find((pl) => pl.name && (c.on === `look:${c.block}:${pl.name}` || c.on === `block:${pl.name}`));
      const made = canvasMade(fresh).map((c) => { const pl = planOfC(c); return { ...c, what: said(c.on)?.what || c.what, why: said(c.on)?.intent || '', status: 'made', ...(t.intent?.id ? { intent: t.intent.id } : {}), ...(pl?.kind ? { kind: pl.kind } : {}), ...(pl?.cites ? { cites: pl.cites } : {}), ...(pl?.choice ? { choice: true } : {}) }; });
      if (made.length) await keepRecord(ctx, page, url, { action: 'block', step: 'run', ...(t.intent?.id ? { intent: t.intent.id } : {}), scope: { block: canvas.block || made.find((c) => c.block)?.block }, ref: { thread: threadId }, changes: made }); } };
  return { ...r, job, stream: (async function* () { try { yield* r.stream; } finally { done(write().catch((e) => console.error('[memory]', threadId, e?.message || e))); } })() }; }

// what travels with a message (references from the board, attached files), as the small pictures its entry shows
async function refsShown(ctx, board, pk) { if (!pk?.refs.length) return []; const listed = await boardList(ctx, board);
  return pk.refs.map((r) => { const e = listed.find((x) => x.id === r.id) || r; return r.kind === 'file' ? { id: r.id, label: r.label, host: '', thumb: r.thumb || '', file: r.mime || 'file' } : { id: r.id, label: e.label, host: e.live?.host && !e.live.miss ? e.live.host : e.source.host, thumb: e.thumb }; }); }

async function reply(ctx, page, body) {
  if (body.repair) return repairReply(ctx, page, body);
  const pid = page.id; const refs = Array.isArray(body.refs) ? body.refs.slice(0, 20).map(String) : []; if (!clip(body.text, 2000) && !refs.length) return err('empty reply');
  // references from the board and attached files travel with the message (shown as thumbnails on the designer's entry); they are for Stardust
  const pk = refs.length ? await boardPack(ctx, body.board, refs, 20) : null; // waits for a reference still being saved
  const text = clip(body.text, 2000) || (pk?.refs.some((r) => r.kind !== 'file') ? 'Infuse this.' : 'Use the attachment.');
  const shown = await refsShown(ctx, body.board, pk);
  // a review Stardust asked for itself (it looks at what it made): kept in the thread as such, not as the designer's words
  const review = reviewOf(body.review); let threads, t;
  const none = await onThreads(ctx, pid, async (list) => { threads = list; t = threads.find((x) => x.id === body.threadId); if (!t) return err('unknown thread', 404);
  if (typeof body.block === 'string' && /^[a-z0-9-]{2,60}$/.test(body.block)) t.block = body.block; // the element's block (the overlay knows it): the site's memory is by block
  // how far this comment's changes reach (the card's switch): kept on the thread, and on each proposal made under it
  if (body.reach && typeof body.reach === 'object') t.reach = reachOf(body.reach, { fresh: true }) || { level: 'element' };
  t.entries.push({ id: mkId('e'), author: 'designer', text, at: now(), ...(shown.length ? { refs: shown } : {}), ...(review ? { review: true } : {}) });
  // what act or ask assumed to send it here (intake.mjs), said in the thread before the answer: kept where the work is, and undoable there
  if (typeof body.assumed === 'string' && body.assumed.trim()) t.entries.push({ id: mkId('e'), author: 'stardust', text: `Assumed: ${clip(body.assumed.trim(), 300)}.`, at: now(), assumed: true });
  if (aboutFrom(body.about)) t.about = aboutFrom(body.about);
  await saveThreads(ctx, pid, threads); return null; }); if (none) return none;
  if (refs.length) { const r = await stardustReply(ctx, page, body, t, threads, text, refs); return r.stream ? { stream: (async function* () { yield { type: 'agent', agent: 'stardust' }; yield* r.stream; })() } : r; }
  // Who answers: OpTel when the question is about visitors (this page or anywhere on the site; needs the site's key here),
  // Stardust for the rest. @OpTel / @Stardust decide; otherwise a short model call (already made by the overlay via `route`, else here).
  const src = await sourceOf(ctx, body.url, body.dataFrom); if (!ctx.llm || !src || !(await hasKey(ctx, body.url, src))) return stardustReply(ctx, page, body, t, threads, text);
  return { stream: (async function* () {
    const who = ['optel', 'stardust'].includes(body.agent) ? body.agent : await whoAnswers(ctx, { text, thread: { entries: t.entries.slice(0, -1) } }); yield { type: 'agent', agent: who };
    if (who === 'optel') { yield* optelReply(ctx, page, body, t, threads, text, src); return; }
    const r = await stardustReply(ctx, page, body, t, threads, text); if (r.stream) yield* r.stream; else yield { type: 'error', message: r.body?.error || 'Stardust could not answer.' };
  })() };
}

// The reply in parts (the card's answer): what is said beside a change.
// noteOf: the note of a change on a page, held to the 20 words the prompt asks for: whole sentences that fit; when those hold too little to
//         say anything ("Done.", "Set to approx."), all of it when it is not much longer, else to the end of a clause, else the first 20 words. over: how many words the model wrote, only when it was cut
// didOf:  what was done in a few words ("Made the heading bolder"): plain text of 60 characters at most, cut at a word, no full stop
export const NOTE_WORDS = 20; const NOTE_ROOM = 34;
export const noteOf = (note) => { const t = String(note || '').trim(); const n = countWords(t); if (n <= NOTE_WORDS) return { text: t };
  const s = sentences(t, NOTE_WORDS); if (countWords(s) >= 6 && !s.endsWith('…')) return { text: s, over: n }; if (n <= NOTE_ROOM) return { text: t, over: n };
  const head = t.split(/\s+/).slice(0, NOTE_ROOM).join(' '); const at = Math.max(...[...head.matchAll(/[;,:](?=\s)/g)].map((m) => m.index), -1); const cl = at > 0 ? head.slice(0, at) : ''; return { text: countWords(cl) >= 10 ? `${cl}.` : words(t, NOTE_WORDS), over: n }; };
const DIRECTION = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g; // marks that turn the reading direction of what follows
export const didOf = (did) => { const t = String(did || '').replace(/<[^>]*>/g, ' ').replace(DIRECTION, '').replace(/[<>\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').trim();
  return (t.length <= 60 ? t : t.slice(0, 61).replace(/\s+\S*$/, '').slice(0, 60)).replace(/[\s.…]+$/, ''); };
// OpTel answers in the thread: its tools reach this page's read and the whole site's last 30 days.
// (also: what the caller adds to the entry before it is kept, the route `answer`'s fields)
async function* optelReply(ctx, page, body, t, threads, text, src, also = null) {
  try {
    const device = body.device === 'desktop' ? 'desktop' : 'mobile'; const r = await ctx.store.get(`optelread:${sp(ctx, page.id)}:${device}`);
    const issues = (one) => threads.filter((x) => x.kind === 'issue' && (!one || (x.device || 'mobile') === one)).map((x) => ({ status: x.status, title: x.title, text: x.entries[0]?.text }));
    // (no read section by section on this device: the page's data view, all its visits read together, as the signals show it)
    const kept = r ? null : await ctx.store.get(`variantsdata:${page.id}${ctx.space ? `:${ctx.space}` : ''}`); // (a read that fails is told as an error, never as "not read yet")
    const here = !r ? hereOfData(kept, issues()) : { device, summary: r.summary, facts: { views: r.facts.estViews, deviceShare: r.facts.deviceShare, sampled: r.facts.bundles, days: r.facts.days, channels: r.facts.channels, bounce: r.facts.bounce, cookieBannerShown: r.facts.consentShown },
      sections: (r.sections || []).map((x) => ({ n: x.n, heading: x.heading, block: x.block, ...(x.reach == null ? { reach: 'not known' } : x.most > x.reach ? { reachAtLeast: x.reach, reachAtMost: x.most } : { reach: x.reach }), clicks: x.clicks, form: x.form })),
      issues: issues(device) };
    for await (const ev of optelAgent(ctx, { url: body.url, given: !!src.given, domain: src.domain, path: src.path, hourly: src.hourly, text, thread: { entries: t.entries.slice(0, -1) }, here })) {
      if (ev.type !== 'answer') { yield ev; continue; }
      const e = { id: mkId('e'), author: 'optel', text: sentences(ev.note || 'No answer.', 45), unchecked: ev.unchecked?.length ? ev.unchecked : undefined, suggest: ev.suggest?.length ? ev.suggest : undefined, ...(ev.figure ? { figure: ev.figure } : {}), ...(ev.shares ? { shares: ev.shares } : {}), at: now() };
      if (also) Object.assign(e, also(e));
      yield await onThreads(ctx, page.id, async (list) => { if (!caughtUp(threads, t, list)) return { type: 'error', message: DELETED }; if (e.answer) t.about = e.answer.about; t.entries.push(e); await saveThreads(ctx, page.id, threads); return { type: 'result', entry: e, thread: t }; });
    }
  } catch (e) { console.error('[optel]', t.id, e?.message || e); yield { type: 'error', message: clip(e?.message || e, 300) }; }
}

// A change the overlay checked on the page and found broken (covered, invisible, collapsed): Stardust writes it once more, against
// the page as it was before it, and the new answer takes the first one's place in the thread.
async function repairReply(ctx, page, body) {
  const threads = await loadThreads(ctx, page.id); const t = threads.find((x) => x.id === body.threadId); const e = t?.entries.find((x) => x.id === body.repair?.entryId);
  if (!e?.proposal || e.author !== 'stardust') return err('no change to repair', 404); if (e.repaired) return err('this change was already repaired once');
  const request = t.entries.slice(0, t.entries.indexOf(e)).reverse().find((x) => x.author === 'designer'); if (!request) return err('no request behind this change');
  const findings = (Array.isArray(body.repair.findings) ? body.repair.findings : []).slice(0, 5).map((f) => clip(f, 300)).filter(Boolean); if (!findings.length) return err('nothing to repair');
  return stardustReply(ctx, page, body, t, threads, request.text, [], { entry: e, request, findings, noLook: body.repair.noLook === true });
}

async function stardustReply(ctx, page, body, t, threads, text, refs = [], repair = null) { const began = now();
  const pid = page.id;
  const d = await pageData(ctx, page); const region = d.reading.regions.find((r) => r.id === t.regionId) || null; const lessons = lessonsById(d.lessons, t.lessonIds);
  const audience = body.audience || page.optel?.audience, device = body.device || page.optel?.device;
  // the request's reach (PROMPT-SCOPE-LEVELS.md): block or style changes are made for every page, and kept for the site as well as in the thread
  // a new look: the classes of the block's looks the overlay knows (the new one must be none of them); the answer's <look> turns the reach into its variant
  let reach = reachOf(body.reach, { fresh: true }); const reachCss = reach ? clip(body.reach?.css, 12000) : '';
  // on a block's canvas every request carries the block (`canvas`), its CSS and the pinned instance's classes (`own`): there the answer may make
  // new looks of it when the designer asks for new variants in their own words (<look>s), at whatever reach the card is
  const canvas = typeof body.reach?.canvas === 'string' && /^[a-z0-9-]{1,60}$/.test(body.reach.canvas) ? body.reach.canvas : null;
  // the block output has its reach: every block of the name (DESIGNER decision 13: the reach is the one the creator expects; never asked)
  if (body.output === 'block' && canvas && (!reach || reach.level === 'element')) reach = { level: 'block', block: canvas };
  const own = (Array.isArray(body.reach?.own) ? body.reach.own : reach?.level === 'new' ? reach.classes || [] : []).filter((c) => typeof c === 'string' && /^[a-z0-9][a-z0-9-]{0,60}$/.test(c)).slice(0, 8);
  const looks = reach?.level === 'new' || canvas ? [...new Set((Array.isArray(body.reach?.looks) ? body.reach.looks : []).filter((c) => typeof c === 'string' && LOOK.test(c)).slice(0, 40))] : [];
  const forSite = async (e, from) => { if (!(e?.proposal && reach) && !from) return; const add = e?.proposal && reach ? [{ proposalId: e.proposal.id, threadId: t.id, page: pid, pageUrl: clip(body.url, 400), ...siteReach(reach), ops: e.proposal.ops, ...(e.node ? { node: e.node, from: e.from } : {}), note: e.proposal.note, shown: true, at: now() }] : [];
    await siteEdit(ctx, body.url, (l) => [...l.filter((c) => c.proposalId !== from), ...add]); };
  // the changes a new one takes the place of (the model's <replaces>): kept in the thread as history, switched off, and pointing at the new
  // one. `from`: the change a repair removed; what pointed at it points at the repair's change, or comes back when the repair made none.
  const takeOver = async (pr, from = null, carried = []) => { const all = t.entries.map((x) => x.proposal).filter(Boolean); const back = [];
    if (from) for (const p of all) if (p.replacedBy === from) { if (pr) p.replacedBy = pr.id; else { delete p.replacedBy; p.shown = true; back.push(p); } }
    const ids = pr ? [...new Set([...(pr.replaces || []), ...carried])].filter((id) => id !== pr.id && all.some((p) => p.id === id)) : [];
    if (pr) { if (ids.length) pr.replaces = ids; else delete pr.replaces; }
    for (const p of all) if (ids.includes(p.id)) { p.replacedBy = pr.id; p.shown = false; }
    const site = [...all.filter((p) => ids.includes(p.id) && p.reach).map((p) => [p.id, false]), ...back.filter((p) => p.reach).map((p) => [p.id, true])];
    if (site.length) { const set = Object.fromEntries(site); await siteEdit(ctx, body.url, (l) => l.map((c) => (c.proposalId in set ? { ...c, shown: set[c.proposalId] } : c))); } };
  // the site's design system (GENERATION.md C1), read once the stream starts; its rules checked in code on every change (C9): raw values that
  // are tokens written as tokens, what is left said on the entry
  let ds = null; const dsP = designOf(ctx, sourceFor(ctx, body.url, ctx.ghToken)).catch((e) => ({ state: 'error', error: e.message })); // started now: it overlaps what follows
  // On a block's canvas, with an engine on the host: the agent with tools (engine.mjs), not the one call below
  // the canvas of a new block (use cases 2 and 3): only on the engine
  if (body.reach?.newBlock && typeof body.reach.newBlock === 'object') { if (!ctx.engine || ctx.env?.SL_ENGINE === 'off') return err('A new block needs Stardust\'s engine, which is off on this server.', 409); return blockReply(ctx, page, body, t, text, { dsP }); }
  if (canvas && ctx.engine && !refs.length && !repair && ctx.env?.SL_ENGINE !== 'off') return engineReply(ctx, page, body, t, text, { reach, canvas, own, looks, dsP });
  // (a change of the page as the model says it: its note at 20 words; a look, a prepared answer, references and an answer with no change keep
  // their own length. did goes with a change only: an answer that changed nothing did nothing)
  // the changes of this comment the person's own act takes the place of (its reach changed: the words run again), with the ones the model names
  let instead = repair ? [] : replacesOf(body).replaces || [];
  let named = ''; // the comment's name as this answer gives it, kept with it
  const finish = (note, patch, extra = {}, { did = '', ...more } = {}) => onThreads(ctx, pid, async (list) => { if (!caughtUp(threads, t, list)) return { type: 'error', message: DELETED }; if (t.halted >= began) return { type: 'stopped' }; if (named) t.title = named; if (patch?.look) t.reach = reach;
     const page20 = patch?.ops && !patch.look && !extra.prepared && !refs.length; const nt = page20 ? noteOf(note || 'Done.') : { text: words(note || 'Done.', refs.length ? 45 : 30) }; const said = patch?.ops ? didOf(did) : '';
    const e = { id: mkId('e'), author: 'stardust', text: nt.text, at: now(), ...(said ? { did: said } : {}), ...(nt.over ? { over: nt.over } : {}), ...more };
    if (repair?.noLook && patch?.ops) patch = { ...patch, ops: withoutLookClicks(repair.entry.proposal?.ops, patch.ops) };
    // what the model wrote is checked part by part (modelOps). A single call has no second turn, and a change is one piece (its markup without
    // its styles is worse than no change): with any part that may not be kept none of it is, and the answer says why, as the engine's tool does
    const kept = patch?.ops ? modelOps(scopeOps(patch.ops, reach)) : null; if (kept?.left.length) { e.text = `Nothing changed: the change could not be kept as written (${kept.left.slice(0, 4).join('; ')}${kept.left.length > 4 ? '; and more' : ''}). Ask again.`; delete e.did; delete e.over; }
    if (kept?.ops.length && !kept.left.length) { const ck = checkOps(kept.ops, ds?.pack, reach); e.proposal = { id: mkId('p'), ops: ck.ops, note: words(note, 30), ...(reach ? { reach } : {}), ...extra }; if (instead.length) { e.proposal.replaces = [...new Set([...(e.proposal.replaces || []), ...instead])]; instead = []; } // (once: by the first change this answer makes; takeOver keeps those that are the comment's)
      if (ck.fixed.length || ck.findings.length) e.checks = { fixed: ck.fixed.slice(0, 20), findings: ck.findings.slice(0, 5) };
      const lk = e.proposal.reach?.level === 'variant' && e.proposal.reach.look; if (lk) { const node = `look:${e.proposal.reach.block}:${lk.class}`; Object.assign(e, { node, from: keepFrom(threads, node, lineage(body.from, { look: e.proposal.reach })) }); } } // lineage (elements.mjs)
    // a repair takes the first answer's place (the first change is already off the page)
    if (repair) { const was = t.entries.find((x) => x.id === repair.entry.id) || repair.entry; const from = was.proposal?.id; const carried = was.proposal?.replaces || []; delete was.proposal; delete was.suggest; for (const k of ['did', 'over', 'values']) delete was[k]; Object.assign(was, e, { id: was.id, repaired: { findings: repair.findings, from } }); await takeOver(was.proposal || null, from, carried); await saveThreads(ctx, pid, threads); await forSite(was, from); return { type: 'result', entry: was, thread: t }; }
    t.entries.push(e); if (e.proposal) await takeOver(e.proposal); await saveThreads(ctx, pid, threads); await forSite(e, null); return { type: 'result', entry: e, thread: t }; });
  // (the moves, moves.mjs: offered on a page only, and only when the overlay that asks says it runs them)
  const moves = body.moves === true && !repair && !canvas && reach?.level !== 'new';
  const free = !refs.length && !repair; // a plain request: prepared answers may serve it

  // The designer asks about a new design and one is prepared for this page: offer it in the thread, no model call.
  if (free && page.redesign?.prepared && /new design|redesign|new look|design system|new version|restyle/i.test(text)) {
    const rd = page.redesign; return { stream: (async function* () { yield await finish(`Yes: ${rd.designName || rd.design}. I can apply it to this page, every word and image kept.`, null, {}, { redesign: { design: rd.design, draftUrl: rd.draftUrl, thumbnail: rd.thumbnail, name: rd.designName || rd.design } }); })() };
  }
  // Prepared candidates for this tension. Two kinds: the memory's own suggestions (any generic "what do you suggest?" may use them)
  // and ideas that came from a designer's brief, which only a designer describing that idea again can summon — never "something else".
  const unusedIds = (t.candidates || []).filter((c) => !t.entries.some((e) => e.proposal?.candidateId === c));
  const unused = (await Promise.all(unusedIds.map((id) => loadCandidate(ctx, page, id)))).filter(Boolean);
  const designerIdea = (c) => /designer/i.test(c.author || '');
  const usePrepared = (c) => ({ stream: (async function* () { yield { type: 'text', text: c.name }; yield await finish(`${c.name}: ${words(c.rationale, 22)}`, { ops: c.ops }, { candidateId: c.id, prepared: true, impact: candidateImpact(c, audience, device) }); })() });
  if (free && unused.length && /suggest|improv|propos|candidate|idea|show me|what would you|try something/i.test(text)) { const c = unused.find((x) => !designerIdea(x)); if (c) return usePrepared(c); }
  if (free && unused.length && ctx.llm) { const id = await matchCandidate(ctx, text, unused).catch(() => null); const c = id && unused.find((x) => x.id === id); if (c) return usePrepared(c); }
  // no model: said in the thread, where the request is, so it is still there when the person looks back (a repair has an answer already)
  if (!ctx.llm) return repair ? err('Live changes are not enabled on this server (no model key).', 503)
    : { stream: (async function* () { yield await finish('This server has no model key, so I can\'t answer. Set ANTHROPIC_API_KEY where it runs, restart it and ask again.'); })() };
  const applied = t.entries.map((e) => e.proposal).filter((p) => p?.candidateId).pop(); const candidate = applied ? await loadCandidate(ctx, page, applied.candidateId) : null;
  const target = { selector: t.selector, html: clip(body.target?.html, 20000), css: clip(body.target?.css, 8000), vars: clip(body.target?.vars, 6000), other: clip(body.target?.other, 3000) };
  const blockName = (b) => (typeof b === 'string' && /^[a-z0-9-]{2,60}$/.test(b) ? b : null); const list = (x) => (Array.isArray(x) ? x : []);
  // the sections' CSS shares a budget the overlay splits (the pinned section first, a block the designer names next); the scripts are the
  // blocks' own modules, three at most; `have` says what was cut or could not be read, for the model's inventory (llm.mjs given)
  const map = body.map && typeof body.map === 'object' ? { outline: clip(body.map.outline, 9000), near: list(body.map.near).slice(0, 3).map((n) => ({ selector: clip(n.selector, 300), html: clip(n.html, 8000) })), css: clip(body.map.css, 16000),
    scripts: list(body.map.scripts).slice(0, 3).map((x) => ({ block: blockName(x?.block), js: clip(x?.js, 6000), cut: !!x?.cut || String(x?.js || '').length > 6000 })).filter((x) => x.block && x.js),
    have: { css: list(body.map.have?.css).slice(0, 3).map((c) => ({ section: clip(c?.section, 120), cut: !!c?.cut || String(body.map.css || '').length > 16000 })).filter((c) => c.section), noScript: list(body.map.have?.noScript).map(blockName).filter(Boolean).slice(0, 6) } } : null;
  // this thread's changes that are on the page (the overlay says which): shown to the model with ids it can name in <replaces>
  const active = list(body.active).slice(0, 20).map(String);
  const mine = t.entries.filter((e) => e.proposal && e !== repair?.entry && active.includes(e.proposal.id)).slice(-6).map((e, i) => ({ label: `c${i + 1}`, id: e.proposal.id, note: clip(e.proposal.note || e.text, 200), ops: e.proposal.ops }));
  const [views, decisions] = await Promise.all([loadViews(ctx, pid), loadDecisions(ctx, pid)]); const elsewhere = [ledger({ threads, decisions, views, current: t.id }), await siteMemory(ctx, page, body.url, t.block), siteChangesText(await siteChanges(ctx, body.url), pid), await actionsBrief(ctx, page, body.url, t.block)].filter(Boolean).join('\n\n');
  const before = repair ? t.entries.slice(0, t.entries.indexOf(repair.request)) : t.entries.slice(0, -1);
  const said = { thread: { entries: before }, reply: text, target, region, lessons, candidate, map, elsewhere, mine, reach: reach && { ...reach, css: reachCss }, canvas: canvas && { block: canvas, css: clip(body.reach?.blockCss, 12000) }, repair: repair && { noLook: repair.noLook, findings: repair.findings, note: repair.entry.proposal?.note || repair.entry.text, ops: repair.entry.proposal?.ops || [] } };
  const asked = withScreen(userMessage(said), body.screen);
  // infusion: the references come first (pictures + what makes them), then the designer's screen and request
  const pk = refs.length ? await boardPack(ctx, body.board, refs, 20) : null; if (refs.length && !pk.refs.length) return err('Those references are no longer on the board.', 404);
  const user = pk ? [...pk.content, ...(typeof asked === 'string' ? [{ type: 'text', text: asked }] : asked)] : asked;
  // The one call (no engine, a repair, references): the page's own code first, marked, then the screen and what changes, so the next
  // request in the thread reads that code from cache (cache.mjs). With references the message stays as it was: they come first, as the
  // instructions say, and are this request's alone.
  const single = () => { if (pk) return user; const u = userMessage({ ...said, code: true }); if (!u.code) return user; const rest = withScreen(u.rest, body.screen); return [stable(u.code), ...(typeof rest === 'string' ? [{ type: 'text', text: rest }] : rest)]; };
  return { stream: (async function* () { let out = '', stop = '';
    // a page built in a Stardust design system: the system's rules come with every request, so changes stay in it (the signature, the palette's roles)
    const design = page.data?.design ? await ctx.assets.json(page.data.design).catch(() => null) : null; const t0 = performance.now();
    // the site's own design system (design/), with the designer's token or a local folder: the overlay hears how it went once per site
    ds = await dsP; yield designEvent(ds);
    const dsBlock = reach?.block || canvas || t.block || null; const dsText = ds.pack ? designFor(ds.pack, { block: ds.pack.components?.[dsBlock] ? dsBlock : null, task: canvas || reach?.level === 'new' ? 'generate' : 'reply' }) : '';
    if (pageOnEngine(ctx, { refs, repair, canvas })) { // the same rules and context, the answer a tool call (engine.mjs pageExtension)
      const sys = system({ pageName: page.name, audience: d.reading.audiences?.[audience]?.label, design, designSystem: dsText, memory: !!elsewhere, reach, looks, canvas, tools: true, moves });
      const doc = { threadId: t.id, pageId: pid, url: clip(body.url, 400), space: ctx.space || '', ...relayOf(body), block: dsBlock, reach: reach && reach.level !== 'new' ? siteReach(reach) : null, ...packOf(ctx, ds),
        mine: mine.map((m) => ({ label: m.label, id: m.id })), ...replacesOf(body), ...(moves ? { moves: true } : {}), system: sys.map((b) => b.text).join('\n\n'), target: { selector: target.selector, html: target.html, css: target.css }, ...pageBlocks(body) };
      if ((yield* engineStream(ctx, pid, t, text, { kind: 'page', doc: { ...doc, kind: 'page' }, input: piInput(user), target, fallback: true })) !== 'fallback') return; }
    try { for await (const ev of events(ctx, 'stardust.reply', { system: system({ pageName: page.name, audience: d.reading.audiences?.[audience]?.label, design, designSystem: dsText, memory: !!elsewhere, reach, looks, canvas, infuse: pk?.refs.filter((r) => r.kind !== 'file').length || 0, attach: pk?.refs.filter((r) => r.kind === 'file').length || 0, moves }), user: single() })) { if (ev.type === 'text') out += ev.text; if (ev.type === 'restart') out = ''; if (ev.type === 'done') { stop = ev.stop; noteLlm(ctx, ev, modelFor(ctx, 'stardust.reply').effort); console.log(`[reply] ${page.id} ${ev.model || ''} ${ev.usage?.speed || ''} effort ${modelFor(ctx, 'stardust.reply').effort} ${Math.round(performance.now() - t0)} ms · in ${ev.usage?.input_tokens} (from cache ${ev.usage?.cache_read_input_tokens || 0}, kept ${ev.usage?.cache_creation_input_tokens || 0}) · out ${ev.usage?.output_tokens} · stop ${ev.stop} · map ${map ? 'yes' : 'no'} · mine ${mine.length} · scripts ${map?.scripts?.length || 0}${pk ? ` · refs ${pk.refs.length}` : ''}`); } if (ev.type !== 'done') yield ev; }
      const { title, did, note, patch, suggest, replaces, look, looks: made, moves: shown } = parseParts(out); const sug = suggestions(suggest);
      // the thread's name in its card's header (as AWT's request title): the latest answer's
      if (title) { const tt = clip(title.replace(/[✦.]+$/g, '').replace(/^✦\s*/, '').trim(), 60); named = tt; }
      // New looks (at the "new" reach, or asked for on a block's canvas): each <look> with its patch is a change of its own, a variant of its
      // class (newLook), six at most; the thread goes on in the last. At the "new" reach a patch without <look> is one look named by the title.
      const fresh = made.length ? made : reach?.level === 'new' && patch && !patch.error ? [{ ...(look || {}), patch }] : [];
      if ((reach?.level === 'new' || canvas) && fresh.length) {
        const base = { level: 'new', block: reach?.level === 'new' ? reach.block : canvas, classes: own }; const taken = [...looks]; const ok = [];
        for (const f of fresh.slice(0, 6)) { const p = f.patch?.error ? f.patch : newLook(base, f.patch || {}, f.class ? { class: f.class, note: f.note } : null, title, taken); if (p.error) { yield { type: 'error', message: p.error }; continue; } taken.push(p.look.class); ok.push({ p, note: f.note }); }
        if (!ok.length) { yield await finish(note || out.slice(0, 200), null); return; }
        let last = null; for (const [i, x] of ok.entries()) { reach = x.p.look.reach; last = await finish(i === 0 ? note || x.note : `${x.p.look.class}: ${x.note || 'a new look'}`, x.p, {}, { ...(ok.length === 1 ? { did } : {}), ...(i === ok.length - 1 && sug.length ? { suggest: sug } : {}) }); yield last; }
        console.log(`[reply] ${page.id} new look${ok.length === 1 ? '' : 's'} of ${base.block}: ${ok.map((x) => x.p.look.class).join(', ')}`);
        const tn = await tunerStep(ctx, pid, t, threads, last.entry, { text, target, reach }); if (tn) yield tn; return; }
      // what it shows comes before what it says (one that is not a move, or one too many, is left out)
      if (moves && shown.length) { for (const x of shown) { const site = x?.move === 'page' ? await siteRecord(ctx.store, body.url) : null; const pagesOf = site ? await siteList(ctx.store, body.url) : null; const ev = await onThreads(ctx, pid, async (list) => { if (!caughtUp(threads, t, list)) return null; const m = moveEntry(t, x, { list: pagesOf }); if (m.no) return null; t.entries.push(m.entry); await saveThreads(ctx, pid, threads); return { type: 'result', entry: m.entry, thread: t }; }); if (ev) yield ev; }
        out = out.replace(/<move>[\s\S]*?(?:<\/move>|$)/g, '').trim(); }
      if (patch?.error) yield { type: 'error', message: patch.error };
      const took = patch && !patch.error ? [...new Set(String(replaces || '').match(/\bc\d+\b/g) || [])].map((l) => mine.find((m) => m.label === l)?.id).filter(Boolean) : []; if (took.length) console.log(`[reply] ${page.id} takes the place of ${took.join(', ')}`);
      // the answer cut off by its token cap (thinking took the room): the designer learns that, not "Done."
      const cut = stop === 'max_tokens' && !patch; if (cut) yield { type: 'error', message: 'The answer ran out of room before a change.' };
      const res = await finish(cut ? 'Ran out of room before a change; ask again.' : note || out.slice(0, 200), patch && !patch.error ? patch : null, took.length ? { replaces: took } : {}, { did, ...(sug.length && !cut ? { suggest: sug } : {}) }); yield res;
      // tuners (TUNERS.md): a late event after the answer, so the designer reads the answer while the tuners are decided
      if (!cut) { const tn = await tunerStep(ctx, pid, t, threads, res.entry, { text, target, reach }); if (tn) yield tn; }
    } catch (e) { console.error('[reply]', t.id, e?.message || e); yield { type: 'error', message: clip(e?.message || e, 300) }; } })() };
}

// Tuners (docs/TUNERS.md): after Stardust's answer a second, short call decides which numeric properties make the most sense to
// tune that change on that part by hand (not merely what changed; related knobs allowed; each with its own selector). The values are the
// page's to fill. A tuners-only answer (no change) adds to the thread's latest tuner set, which moves to this answer, where the
// designer looks; its tuning keeps editing the earlier proposal (`tunes`). An answer with a change starts its own set.
async function tunerStep(ctx, pid, t, threads, e, { text, target, reach }) { if (!ctx.llm || !e || e.author !== 'stardust') return null; const only = !e.proposal; const t0 = performance.now();
  // the answer is already on the designer's screen: the tuner call gets 12 s, and a failure is said in the entry (an empty set is never silent)
  let got, failed = ''; let timer; try { got = await Promise.race([tunersFor(ctx, { text, note: e.text, ops: e.proposal?.ops || [], target, reach, only }), new Promise((_, no) => { timer = setTimeout(() => no(new Error('the tuner step took too long')), Number(ctx.env?.SL_TUNERS_MS) || 12000); })]); } catch (er) { console.error('[tuners]', t.id, er?.message || er); failed = 'The tuners could not be worked out this time: ask again (“let me tune …”).'; } finally { clearTimeout(timer); }
  if (got) { noteLlm(ctx, got.done, modelFor(ctx, 'stardust.tuners').effort); console.log(`[tuners] ${pid} ${got.done.model || ''} ${Math.round(performance.now() - t0)} ms · ${got.tuners.length} tuner${got.tuners.length === 1 ? '' : 's'}${only ? ' · no change' : ''}: ${got.tuners.map((x) => `${x.property} @ ${x.selector}`).join(', ')}`); }
  // the thread list as it is now, not as the reply read it seconds ago: a switch flipped or a comment made meanwhile is kept
  return onThreads(ctx, pid, async (list) => { const ft = list.find((x) => x.id === t.id); const fe = ft?.entries.find((x) => x.id === e.id); if (!fe) return null;
  if (!got) { fe.tunote = failed; await saveThreads(ctx, pid, list); return { type: 'tuners', entry: fe, thread: ft }; }
  // an empty or short set is said in the entry (tunote), never left as the answer's promise alone
  if (got.tunote) fe.tunote = got.tunote; else delete fe.tunote; if (!got.tuners.length) { await saveThreads(ctx, pid, list); return { type: 'tuners', entry: fe, thread: ft }; } const key = (x) => `${x.selector}|${x.property}`;
  const prev = only ? [...ft.entries].reverse().find((x) => x !== fe && x.tuners?.length) : null;
  if (prev) { fe.tuners = [...prev.tuners, ...got.tuners.filter((x) => !prev.tuners.some((p) => key(p) === key(x)))].slice(0, TUNERS_KEPT); fe.tunes = prev.tunes || prev.proposal?.id || null; if (prev.tuned?.length) fe.tuned = prev.tuned; delete prev.tuners; delete prev.tuned; }
  else fe.tuners = got.tuners;
  await saveThreads(ctx, pid, list); return { type: 'tuners', entry: fe, thread: ft }; }); }

// What the change does to visitor behaviour: from the candidate's reading when prepared, else estimated by the model from the lessons.
async function impact(ctx, page, body) {
  const pid = page.id; const threads = await loadThreads(ctx, pid); const t = threads.find((x) => x.id === body.threadId); const e = t?.entries.find((x) => x.proposal?.id === body.proposalId); if (!e) return err('unknown proposal', 404);
  const push = async (text, kind) => { const n = { id: mkId('e'), author: 'optel', kind: 'impact', text: words(text, 30), basis: kind, at: now() }; return onThreads(ctx, pid, async (list) => { if (!caughtUp(threads, t, list)) return { type: 'error', message: DELETED }; t.entries.push(n); const p = t.entries.find((x) => x.proposal?.id === body.proposalId)?.proposal; if (p) p.impacted = true; await saveThreads(ctx, pid, threads); return { type: 'result', entry: n, thread: t }; }); };
  if (e.proposal.impact) return { stream: (async function* () { yield await push(e.proposal.impact, 'prepared'); })() };
  if (!ctx.llm) return err('no model key', 503);
  const d = await pageData(ctx, page); const region = d.reading.regions.find((r) => r.id === t.regionId) || null; const lessons = lessonsById(d.lessons, t.lessonIds); const audience = body.audience || page.optel?.audience;
  const user = impactMessage({ note: e.proposal.note, patch: { ops: e.proposal.ops }, region, lessons, audienceLine: audienceLine(d.reading, audience) });
  return { stream: (async function* () { let out = ''; try { for await (const ev of events(ctx, 'optel.impact', { system: [{ type: 'text', text: 'You are Real Usage Data, the site\'s memory: real visitor data of this site, honest about what it has not seen. Short, number first, no hedging words beyond "estimated" or "no precedent". Speak the designer\'s language: never name products, vendors or platforms (no AEM, EDS, Edge Delivery, DA, Experience Workspace, Operational Telemetry, RUM, OpTel); say what a thing is in plain words.' }], user })) { if (ev.type === 'text') out += ev.text; if (ev.type === 'restart') out = ''; if (ev.type === 'done') noteLlm(ctx, ev); if (ev.type !== 'done') yield ev; }
    yield await push(parseParts(out).note || out.slice(0, 200), 'estimated'); } catch (er) { yield { type: 'error', message: clip(er?.message || er, 300) }; } })() };
}

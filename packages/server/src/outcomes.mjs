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
// Measures on the server (docs/MEASURES.md): the probes a page's versions leave (kept per page and space, like its variants), the read of a
// probe when there is no extension (the key kept here, the same module as the browser's: measures.mjs), and an outcome kept twice: as a
// finding of the page (kind outcome, the person's memory: a run's brief reads it, what is proposed next is ranked by it) and as a record
// of the change it measures (MEMORY-PLAN, step 7). Routes:
//   measures          the page's probes, each with its last outcome (for the card)
//   measures/attach   a version and the intent it answers: the probe its goal leaves (the goal its own, else one its findings give)
//   measures/keep     what the creator's browser read for a probe (its counts only), checked, its outcome kept
//   measures/read     the server's own read of a probe (no extension), its outcome kept
// rememberOutcome is the memory's writer for an outcome: the records of every action (MEMORY-PLAN, step 4) may take it over; until then it
// writes its record itself (the memory's database, else the store).
import * as O from './vendor/optel-client.js';
import { memoryFor } from './memorydb.mjs';
import { dataSource, siteOf } from './optel.mjs';
import { pageMatch, samePath } from './optel-pack.mjs';
import { intentOf, checkIntent, findingsCard } from './findings.mjs';
import { edsOf } from './eds-url.mjs';
import { goalOf, probeOf, probeChecked, probeCard, probesFor, changedBlocks, readProbe, countChecked, outcomeOf, outcomeFinding } from './measures.mjs';

const now = () => new Date().toISOString();
const clip = (s, n) => String(s ?? '').slice(0, n);
const sp = (ctx) => (ctx.space ? `:${ctx.space}` : '');
export const probesKey = (ctx, pid) => `probes:${pid}${sp(ctx)}`;
const outcomesKey = (ctx, pid) => `outcomes:${pid}${sp(ctx)}`;
const DAY = 86400e3;

// ---------- the probes of a page ----------
export const loadProbes = async (ctx, pid) => ((await ctx.store.get(probesKey(ctx, pid))) || []).map(probeChecked).filter(Boolean);
export async function keepProbes(ctx, pid, list) { if (!list?.length) return; const had = (await ctx.store.get(probesKey(ctx, pid))) || []; const ids = new Set(list.map((p) => p.id));
  await ctx.store.put(probesKey(ctx, pid), [...had.filter((p) => !ids.has(p?.id)), ...list].slice(-80)); }

// a set of variants as made: the probes each variant leaves (its set's intent, the run's findings, the blocks it changed, the request's
// words), kept with the page's probes; set.probes: { [variant path]: [cards] } (a set's field: a review that writes the variants again keeps it)
export async function measureSet(ctx, pid, { set, intent, findings = [], entries = [], words = '' }) {
  if (!set?.variants?.length || !intent?.id) return set; const html = new Map(); for (const e of entries || []) if (e.variant && !e.variant.replacedBy) html.set(e.variant.slug, e.variant);
  const outcomes = (findings || []).filter((f) => f?.kind === 'outcome'); const kept = []; const cards = {};
  for (const v of set.variants) { const made = html.get(v.slug) || v;
    const ps = probesFor({ intents: [intent], findings, version: { kind: 'variant', id: v.path }, blocks: changedBlocks(made), words, outcomes, at: set.at || now() });
    if (ps.length) { kept.push(...ps); cards[v.path] = ps.map((p) => probeCard(p)); } }
  if (kept.length) { await keepProbes(ctx, pid, kept); set.probes = cards; }
  return set;
}

// where a probe's version is visited, and since when: a variant's address once it is saved (from its set), else the version's own
async function whereRead(ctx, pid, probe, body = {}) {
  let url = typeof body.at === 'string' && /^https?:\/\//.test(body.at) ? clip(body.at, 600) : probe.version?.url || ''; let since = /^\d{4}-\d\d-\d\d/.test(body.since || '') ? clip(body.since, 40) : probe.version?.since || '';
  if (!url && probe.version?.kind === 'variant') { const sets = (await ctx.store.get(`variants:${pid}${sp(ctx)}`)) || []; for (const s of sets) { const v = (s.variants || []).find((x) => x.path === probe.version.id); if (v?.url) { url = v.url; since = since || v.savedAt || s.at || ''; break; } } }
  return { url, since };
}

// ---------- the memory: the outcome as a finding, and the record of the change it measures ----------
// the record (MEMORY-PLAN, "Records for every action"): the intent, the outcome finding, the change with what it did
export function outcomeRecord({ probe, outcome, finding, site = '', pid = '', by = '', at = now() }) {
  return { id: `r_out_${probe.id.slice(3)}`, at, by, scope: { ...(site ? { site } : {}), ...(pid ? { page: pid } : {}), ...(finding?.where?.block ? { block: finding.where.block } : {}) }, action: 'outcome',
    ...(probe.intent ? { intent: probe.intent } : {}), findings: finding ? [finding.id] : [],
    changes: [{ what: probe.version?.change || `the ${probe.version?.kind || 'version'} ${probe.version?.id || ''}`.trim(), version: probe.version?.url || probe.version?.id || '', status: probe.version?.kind === 'variant' ? 'saved' : 'promoted',
      outcome: { probe: probe.id, measure: probe.label, before: outcome.before ?? null, after: outcome.after ?? null, sampled: outcome.sampled ?? 0, verdict: outcome.verdict, sure: !!outcome.sure } }] };
}
// the record written: in the memory's database when the host gives one (a row of the person's, action outcome), else under a key of the
// page's (per space), the last of each probe kept
async function writeRecord(ctx, mem, pid, site, rec) {
  if (mem.db && ctx.db) { await mem.ready;
    await ctx.db.prepare(`INSERT INTO records (owner, id, space, site, page, thread, block, action, at, data) VALUES (?, ?, ?, ?, ?, NULL, ?, 'outcome', ?, ?)
      ON CONFLICT(owner, id) DO UPDATE SET space = excluded.space, at = excluded.at, data = excluded.data`).bind(mem.owner, rec.id, mem.space || '', site || null, pid, rec.scope.block || null, rec.at, JSON.stringify(rec)).run(); return; }
  const k = outcomesKey(ctx, pid); const list = ((await ctx.store.get(k)) || []).filter((r) => r?.id !== rec.id); list.push(rec); await ctx.store.put(k, list.slice(-60));
}
export async function outcomeRecords(ctx, pid) { const mem = memoryFor(ctx);
  if (mem.db && ctx.db) { await mem.ready; const r = await ctx.db.prepare('SELECT data FROM records WHERE owner = ? AND page = ? AND action = \'outcome\' ORDER BY at').bind(mem.owner, pid).all(); return (r?.results || []).map((x) => JSON.parse(x.data)); }
  return (await ctx.store.get(outcomesKey(ctx, pid))) || []; }
// an outcome kept: its finding in place of the probe's earlier one, and its record
export async function rememberOutcome(ctx, { pid, url, probe, outcome, since = '', days = null, at = now() }) {
  const site = siteOf(url, ctx.profiles) || ''; const page = (() => { try { return new URL(url).pathname; } catch { return ''; } })();
  const finding = outcomeFinding(probe, outcome, { at, since, days, site, page }); if (!finding || finding.error) return null;
  const mem = memoryFor(ctx); await mem.saveFindings(pid, { site, replace: ['outcome'], sourceIds: [probe.id], list: [finding] });
  await writeRecord(ctx, mem, pid, site, outcomeRecord({ probe, outcome, finding, site, pid, by: mem.owner, at }));
  return finding;
}

// ---------- reading ----------
// the server's read of a probe (no extension): the bundles of where the version is visited, from when it went live (the last 30 days when
// that is not known), with the key kept here; a block's probe over the pages that use it (paths, on the same site)
export async function serverRead(ctx, { probe, url, since = '', paths = null, fetch: fetchImpl }) {
  const src = dataSource(url, ctx.profiles?.sources || []); if (!src) return { error: 'Not an address.' };
  const stored = await ctx.store.get(`optelkey:${src.domain}`); if (!stored?.key) return { nokey: true, domain: src.domain };
  const start = since ? new Date(since) : new Date(Date.now() - 30 * DAY); const end = new Date(); const days = Math.max(1, Math.round((end - start) / DAY));
  const many = paths?.length ? new Set(paths.map((p) => samePath(p))) : null; const here = pageMatch(src);
  try { const r = await O.loadBundles({ domain: src.domain, domainKey: stored.key, start, end, granularity: days <= 3 ? 'hour' : 'day', checkpoints: ['enter', 'click', 'viewblock'],
    filter: (b) => (many ? many.has(samePath(O.pathOf(b))) : here(O.pathOf(b))), ...(fetchImpl ? { fetch: fetchImpl } : {}) });
  return { count: readProbe(r.bundles, probe, { paths: many ? [...many] : null }), days, domain: src.domain, path: src.path }; }
  catch (e) { return { error: e?.status === 403 ? 'The stored key no longer works for this domain.' : String(e?.message || e).slice(0, 200) }; }
}

// ---------- routes ----------
const lastOutcome = (fs, id) => { const f = fs.find((x) => x.kind === 'outcome' && x.source?.id === id); return f ? { verdict: f.about?.verdict || '', after: f.measure?.now ?? null, sampled: f.measure?.sampled ?? 0, at: f.source?.at || '', since: f.source?.start || '' } : null; };
export async function measuresRoute({ route, body = {}, ctx, url, page, pid, ok, err, needPage, gated = false }) {
  if (!['measures', 'measures/attach', 'measures/keep', 'measures/read'].includes(route)) return null;
  const bad = needPage(); if (bad) return bad; const mem = memoryFor(ctx);
  if (route === 'measures') { const [ps, fs] = await Promise.all([loadProbes(ctx, pid), mem.findings(pid).catch(() => [])]);
    // (each whole, so the creator's browser can read it on its version's visits, with its last outcome)
    return ok({ probes: ps.map((p) => { const o = lastOutcome(fs, p.id); return { ...p, ...(o ? { outcome: o } : {}) }; }), outcomes: findingsCard(fs.filter((f) => f.kind === 'outcome')) }); }
  if (gated) return err('passcode', 401);
  if (route === 'measures/attach') {
    const v = body.version && typeof body.version === 'object' ? body.version : {}; if (!/^[a-z-]{2,20}$/.test(v.kind || '')) return err('Say which version the probe goes on (its kind, and its address once it is visited).');
    const findings = await mem.findings(pid).catch(() => []); const site = siteOf(url, ctx.profiles) || undefined;
    const intent = intentOf(body.intent); if (intent.error) return err(intent.error, 400); const left = checkIntent(intent, findings).filter((x) => !/not among the findings/.test(x)); if (left.length) return err(`That intent does not hold: ${left.join('; ')}`, 400);
    const goal = goalOf(intent, findings, { words: clip(body.words, 2000), outcomes: findings.filter((f) => f.kind === 'outcome') }); if (!goal) return err('That intent has no goal to measure, and none of its findings gives one.', 400);
    // a block's version is read on the pages that use the block: given, else the site's block map's (where)
    const block = goal.measure.locate?.block; const e = v.kind === 'block' && !Array.isArray(v.pages) && block ? edsOf(url) : null; const map = e ? await ctx.store.get(`blockusage2:${e.org}/${e.site}`).catch(() => null) : null;
    const pages = Array.isArray(v.pages) ? v.pages : map?.where?.[block] || [];
    const probe = probeOf(goal, { intent, version: { kind: v.kind, id: clip(v.id || v.url || '', 300), url: /^https?:\/\//.test(v.url || '') ? v.url : '', since: v.since || '', change: v.change || '', pages }, findings, at: now() });
    if (!probe) return err('That goal cannot be measured.', 400);
    await mem.saveIntent(pid, intent, { site }).catch((e) => console.error('[intents]', e?.message || e)); await keepProbes(ctx, pid, [probe]); return ok({ probe }); }
  const probe = (await loadProbes(ctx, pid)).find((p) => p.id === body.probe); if (!probe) return err('There is no such probe on this page.', 404);
  const where = await whereRead(ctx, pid, probe, body);
  // the first read of a version not yet visited (baseline: true): the number today, kept as the probe's baseline when it has none
  const settle = async (count, days) => { const o = outcomeOf(probe, count);
    if (body.baseline === true) { if (o.verdict === 'baseline' || (o.after != null && o.sampled >= 8 && probe.now == null)) { await keepProbes(ctx, pid, [{ ...probe, now: o.after, sampled: o.sampled }]); return ok({ outcome: { ...o, verdict: 'baseline' }, probe: probeCard({ ...probe, now: o.after }) }); } return ok({ outcome: o }); }
    if (!['better', 'worse', 'same', 'baseline'].includes(o.verdict)) return ok({ outcome: o });
    const f = await rememberOutcome(ctx, { pid, url: where.url || url, probe, outcome: o, since: where.since, days }); return ok({ outcome: o, finding: f ? findingsCard([f])[0] : null }); };
  if (route === 'measures/keep') { const c = countChecked(body.count); if (!c) return err('Those counts do not hold.', 400); return settle(c, Number(body.days) > 0 ? Math.min(400, Math.round(Number(body.days))) : null); }
  // measures/read: the server reads where the version is visited (its saved address), else the page as it is now
  const r = await serverRead(ctx, { probe, url: body.baseline ? url : where.url || url, since: body.baseline ? '' : where.since, paths: Array.isArray(body.paths) ? body.paths.filter((p) => typeof p === 'string' && p.startsWith('/')).slice(0, 30) : probe.version?.pages || null, fetch: ctx.optelFetch });
  if (r.nokey) return ok({ nokey: true, domain: r.domain }); if (r.error) return err(r.error, 502);
  return settle(r.count, r.days);
}

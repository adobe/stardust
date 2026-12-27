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
// What a person did on a site and has not saved yet, and what they saved lately (site/progress). Worked out from what is kept already, and
// kept nowhere: handlers.mjs siteProgress reads, this file decides.
//   a change     not saved while it is on, or held by the page's Unsaved entry, and no saved version holds it as it is now: the newest
//                version that has it has other ops, or none has it. An id alone does not say saved: a tuner moved after a save changed it
//   a variant    not saved while it is a draft of its set; a new page while its document is not written
//   a look, a block, a revision made on a block's board: not saved until its record says so (block/written, a version saved there), and
//                again once it is tuned after that
//   a design system's draft: not saved while its version is higher than its last push's; a page migrated to one until it is approved
// What a run is making now is the run's, told by its card: it is in neither list until the run ends.
const DAY = 864e5; const GOING = 10 * 60e3; // (a run marked going for longer than this has stopped without saying so)
const line = (s, n = 160) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const sameOps = (a, b) => JSON.stringify(canon((a || []).slice(0, 200))) === JSON.stringify(canon((b || []).slice(0, 200)));
const later = (a, b) => String(a.at || '').localeCompare(String(b.at || ''));
const isOn = (pr) => pr.shown ?? !pr.discarded;
export const SAVED_MAX = 12;

// a run still going in a thread: a reply under way, or the engine's run not done
export function going(t, now = Date.now()) { const young = (at) => { const ms = Date.parse(at || ''); return Number.isFinite(ms) && now - ms < GOING && now - ms > -DAY; };
  return !!t && ((!!t.busy && young(t.busy.at)) || (!!t.engine && !t.engine.done && young(t.engine.at))); }
// the entries a list counts: all of them, or, while a run is going, those from before it began (an impact being worked out, a repair, add no
// request: what was made before them stays in the list)
const settled = (t, now) => { const all = t.entries || []; if (!going(t, now)) return all; const began = Math.min(...[t.busy?.at, t.engine && !t.engine.done ? t.engine.at : null].map((at) => Date.parse(at || '')).filter((ms) => Number.isFinite(ms) && now - ms < GOING)); return all.filter((e) => !(Date.parse(e.at || '') >= began)); };

// pages: [{ page: { id, path, name }, threads, views, sets }], each as read in the space it was made in
// items: the site's list of changes (sitechanges) in those spaces; records: this person's; systems: [{ id, name, version, at, pushes, pages }]
export function progressOf({ pages = [], items = [], records = [], systems = [], now = Date.now() }) {
  const unsaved = [], saved = []; const at0 = { path: '', name: '' }; const where = (p) => ({ path: p.path, name: p.name });
  // the records of what was made on blocks' boards: each node's last status, where it was saved, and the threads that made them
  const runs = records.filter((r) => r.action === 'block').sort(later); const boards = new Set(runs.map((r) => r.ref?.thread).filter(Boolean)); const nodes = new Map();
  for (const r of runs) for (const c of r.changes || []) if (/^(look|block):/.test(c.on || '')) nodes.set(c.on, { ...nodes.get(c.on), ...(c.what ? { what: c.what } : {}), status: c.status, at: r.at, page: r.scope?.page, where: r.ref?.branch || /^its code/.test(c.why || '') ? 'a branch' : 'a version' });
  for (const [k, n] of [...nodes]) for (const r of records) if (r.action !== 'block' && String(r.at) > String(n.at)) for (const c of r.changes || []) if (c.on === k) nodes.set(k, { ...n, status: c.status, at: r.at });
  const nodeOf = (threadId, pr, node) => { const n = node || (pr.block?.name ? `block:${pr.block.name}` : pr.look?.class && typeof pr.level === 'string' ? `look:${pr.block}:${pr.look.class}` : pr.reach?.look?.class ? `look:${pr.reach.block}:${pr.reach.look.class}` : null);
    if (n) return nodes.has(n) ? n : null; const b = pr.reach?.level === 'block' ? pr.reach.block : pr.level === 'block' && typeof pr.block === 'string' ? pr.block : null; return b && boards.has(threadId) && nodes.has(`block:${b}`) ? `block:${b}` : null; };
  const names = new Map(pages.map((p) => [p.page.id, p.page])); const entryOf = new Map(); const busyNow = new Set();
  const versionsOf = (views) => views.filter((v) => !v.kind || v.kind === 'version' || v.kind === 'changed').sort(later).reverse(); const everyVersion = versionsOf(pages.flatMap((p) => p.views || []));

  for (const { page, threads = [], views = [], sets = [] } of pages) { const on = `page:${page.path}`;
    const versions = versionsOf(views); const held = new Map((views.find((v) => v.kind === 'unsaved')?.patches || []).map((x) => [x.id, x]));
    // (a change for every page of a block is drawn, and saved, on other pages than its comment's: the versions of all pages count)
    const inVersion = (id) => { for (const v of everyVersion) { const p = v.patches?.find((x) => x.id === id); if (p) return p; } return null; };
    for (const t of threads) { const done = settled(t, now); for (const e of (t.entries || []).filter((x) => !done.includes(x))) if (e.proposal) busyNow.add(e.proposal.id);
      for (const e of done) if (e.proposal) entryOf.set(e.proposal.id, e);
      if (t.newPage) { const e = [...done].reverse().find((x) => x.newPage?.html && !x.newPage.replacedBy); const np = e?.newPage; if (!np) continue; const row = { kind: 'page', on: `page:${np.path}`, page: where(page), title: line(np.title || np.path) };
        if (np.written) saved.push({ ...row, at: np.written.at || e.at, where: 'the site' }); else unsaved.push({ ...row, at: e.updatedAt || e.at, thread: t.id }); continue; }
      if (t.variants) continue; // (what its run made is its set's)
      for (const e of done) { const pr = e.proposal; if (!pr || nodeOf(t.id, pr, e.node)) continue; const h = held.get(pr.id); const live = isOn(pr); if (!live && !h) continue; const ops = live ? pr.ops : h.ops; if (!ops?.length) continue;
        const v = inVersion(pr.id); if (v && sameOps(v.ops, ops)) continue;
        unsaved.push({ kind: 'change', on, page: where(page), title: line(e.did || pr.note || e.text), at: e.updatedAt || e.at, thread: t.id, change: pr.id }); } }
    for (const v of versions) saved.push({ kind: 'change', on, page: where(page), title: line(v.name), at: v.eds?.at || v.at, where: 'a version', view: v.id, changes: (v.patches || []).map((x) => x.id).slice(0, 60) });
    for (const s of sets) { const t = threads.find((x) => x.id === s.threadId); const made = going(t, now) ? settled(t, now) : null;
      for (const v of s.variants || []) { const row = { kind: 'variant', on: `variant:${v.path}`, page: where(page), title: line(v.title || v.name || v.slug) }; const e = [...(t?.entries || [])].reverse().find((x) => x.variant?.slug === v.slug);
        if (v.draft) { if (!made || made.some((x) => x.variant?.slug === v.slug)) unsaved.push({ ...row, at: e?.at || s.at, thread: s.threadId }); }
        else if (v.url && !views.some((x) => x.kind === 'changed' && x.setId === s.id)) saved.push({ ...row, at: v.savedAt || s.at, where: 'the site' }); } } }

  // what was made on a block's board: one row an element, its newest item
  const seen = new Set(); for (const c of [...items].sort(later).reverse()) { const on = nodeOf(c.threadId, c, c.node); if (!on || seen.has(on) || c.shown === false || busyNow.has(c.proposalId)) continue; seen.add(on); const n = nodes.get(on);
    if (['discarded', 'taken-back'].includes(n.status)) continue; const e = entryOf.get(c.proposalId); const at = e?.updatedAt || c.at || n.at; if (n.status === 'saved' && !(String(e?.updatedAt || '') > String(n.at))) continue;
    const p = names.get(c.page); let path = ''; try { path = new URL(c.pageUrl).pathname; } catch {} unsaved.push({ kind: on.startsWith('look:') ? 'look' : 'block', on, page: p ? where(p) : { path, name: path }, title: line(n.what || c.note || on), at, thread: c.threadId, change: c.proposalId }); }
  for (const [on, n] of nodes) if (n.status === 'saved') { const p = names.get(n.page); saved.push({ kind: on.startsWith('look:') ? 'look' : 'block', on, page: p ? where(p) : at0, title: line(n.what || on), at: n.at, where: n.where }); }

  for (const d of systems) { const last = [...(d.pushes || [])].sort(later).at(-1); const row = { kind: 'system', on: `system:${d.id}`, page: at0, title: line(d.name) };
    if (d.mine !== false && !(last && last.version >= d.version)) unsaved.push({ ...row, at: d.at }); if (last && last.mine !== false) saved.push({ ...row, at: last.at, where: 'a branch' });
    for (const m of d.pages || []) { const r = { kind: 'migrated', on: `page:${m.path}`, page: { path: m.path, name: m.path }, title: line(m.path), at: m.at, draft: d.id };
      if (m.status === 'approved') saved.push({ ...r, where: (last?.examples || []).includes(m.path) && last.at >= m.at ? 'a branch' : 'a version' }); else unsaved.push(r); } }
  const newest = (l) => l.sort(later).reverse(); return { unsaved: newest(unsaved), saved: newest(saved).slice(0, SAVED_MAX) };
}

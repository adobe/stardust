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
// Stardust — the skills' Worker (BROWSER.md, decided 4: a Worker in an offscreen document, fetching through the background's named
// operations). This function is the Worker's whole script: sandbox.js makes a Worker of its source, in the extension's sandbox page (an origin
// of its own, no extension API, no network at all: its policy lets it run scripts of the extension and from blobs, nothing from anywhere
// else). A skill's files are fetched by the background from its repository at the pinned commit, checked against the digests recorded when
// the skill was installed, and handed over as text: this Worker runs them from blobs. The Optel data a skill reads is fetched by the background, which holds the site's key (the
// skill sees a placeholder, never the key) and answers only for the page's own domain. What it returns goes back as it is, and is checked by
// the background (skills.mjs) before anything keeps it. Two kinds (skills.mjs):
//   optel-cohorts   the first audiences skill, unchanged for its author: its Optel client, its sizing function and its rules, run through
//                   the adapter below (what the overlay did in the page until now) into the audiences shape (skills.mjs audiencesOf)
//   browser-module  a module exporting run({ page, optel, progress }) → { findings }; `optel` is Stardust's Optel client (optel-client.js),
//                   its loadBundles reading the page's domain through the background
// Plain functions, no closure over anything outside: also loaded in Node by the extension's tests (test/skill-runner.test.mjs).
function slSkillRunner() {
  const HELD = 'sl-held';
  // a month of one page, read the way the overlay read it before: hourly files (daily ones are subsampled: on a large site a week of them
  // held 58 of a page's views, where its last day of hourly files held 5,000), the last day first, then a week, then the month, until
  // there are enough views to size
  async function pageViews(o, { domain, path, fetch, endpoint, progress }) {
    const same = (p) => o.normalizePath(p).replace(/\.html$/, '');
    let res = null; let views = []; let days = 30;
    for (const [last, n] of [['1d', 1], ['7d', 7], ['30d', 30]]) {
      res = await o.loadBundles({ domain, domainKey: HELD, last, granularity: 'hour', fetch, ...(endpoint ? { endpoint } : {}), filter: (b) => same(o.pathOf(b)) === path,
        onProgress: (d, t) => progress?.(`${d}/${t} hours`) });
      views = res.bundles.filter((b) => same(o.pathOf(b)) === path); days = n; if (views.length >= 300) break; }
    return { views, days };
  }
  // the cohorts skill's sizing as the audiences a run reads: who visits, what each group does, the flow device → cohort → experience
  function cohortsData(o, sz, rules, views, { skill, domain, days }) {
    const path = o.pathOf(views[0]); const cj = sz.sizeCohorts(o, rules, views, { path });
    const ruleById = new Map((rules.rules || []).map((r) => [r.id, r])); const expLabel = (id) => rules.experiences?.[id]?.label || id;
    const goalText = (g) => (g ? [g.label, g.click && `clicks ${g.click}`, g.path && `goes to ${g.path}`].filter(Boolean)[0] : '');
    const audiences = cj.rules.filter((r) => r.share > 0).sort((a, b) => b.share - a.share).map((r) => ({ id: r.id, label: r.id === 'none' ? 'Everyone else (no rule matched)' : r.label, experience: r.experience ? expLabel(r.experience) : '',
      share: r.share, views: r.views, sampled: r.bundles, lowSample: r.lowSample, modelled: r.modelled, firstVisitAssumed: r.firstVisitAssumed, didNothing: r.today?.didNothing ?? null, goalRate: r.today?.goalRate ?? null, supportRate: r.today?.supportRate ?? null,
      goal: goalText(ruleById.get(r.id)?.goal) || rules.experiences?.[r.experience]?.goalLabel || '', support: goalText(ruleById.get(r.id)?.support), topClicks: (r.today?.topClicks || []).map((c) => ({ label: c.click, share: c.share })) }));
    // the flow: device → cohort → the experience it is for (the skill's own per-stage links, as shares of the page's views; one link per pair)
    const label = new Map(cj.columns.flatMap((c) => c.nodes.map((n) => [n.id, n.label]))); const tot = cj.meta.views || 1; const agg = new Map();
    for (const l of cj.links) { const s0 = l.s[0]; const t0 = l.t[0]; const pair = s0 === 'd' && t0 === 'r' ? [`from ${label.get(l.s)}`, label.get(l.t)] : s0 === 'r' && t0 === 'x' ? [label.get(l.s), `to ${label.get(l.t)}`] : null;
      if (pair) agg.set(pair.join('\u0000'), (agg.get(pair.join('\u0000')) || 0) + l.views); }
    const links = [...agg].map(([k, w]) => { const [source, target] = k.split('\u0000'); return { source, target, value: +(w / tot).toFixed(4) }; }).filter((l) => l.value >= 0.005);
    return { kind: 'audiences', skill: { id: skill.id, repo: skill.repo, ref: skill.ref }, source: { domain, path: cj.meta.path, start: cj.meta.start, end: cj.meta.end, weeks: cj.meta.weeks },
      facts: { views: Math.round(cj.meta.views), sampled: cj.meta.bundles, didNothing: cj.today?.didNothing ?? null, days }, audiences, flow: { nodes: [...new Set(links.flatMap((l) => [l.source, l.target]))], links }, groups: [] };
  }
  // A skill's files as modules, from their checked text (job.sources: { path: text }, each with the digest recorded at install; job.imports:
  // what each imports from the others, { path: { specifier: path } }): a file becomes a module at an address of its own (a blob), its imports
  // of the skill's other files pointing at theirs. Nothing is loaded from the network: a file that is not among those checked does not run.
  function moduleLoader(sources, imports, { address = (text) => URL.createObjectURL(new Blob([text], { type: 'text/javascript' })), load = (u) => import(u) } = {}) {
    const made = new Map(); const making = new Set();
    const at = (p) => { if (made.has(p)) return made.get(p); if (!(p in sources) || making.has(p)) return null; making.add(p); let text = String(sources[p]);
      for (const [spec, dep] of Object.entries(imports?.[p] || {})) { const u = at(dep); if (u) text = text.split(`'${spec}'`).join(`'${u}'`).split(`"${spec}"`).join(`"${u}"`); }
      making.delete(p); const u = address(text); made.set(p, u); return u; };
    return async (p) => { const u = at(p); if (!u) throw new Error(`The skill's file ${p} is not among the files that were checked: not run.`); return load(u); };
  }
  // one job: { skill: { id, repo, ref, kind, files }, sources and imports (its files, checked: above), page: { domain, path }, endpoint? },
  // with the Optel client's source (for browser modules) and a fetch that goes through the background. (load: a test's own way to load a
  // file by its address, base + path, where there are no sources)
  async function run(job, { client, fetch, progress, load = (u) => import(u), address }) {
    const { skill, base, page } = job; const file = job.sources ? moduleLoader(job.sources, job.imports, address ? { address, load } : {}) : (p) => load(base + p);
    if (skill.kind === 'optel-cohorts') { const [o, sz, rm] = await Promise.all(['client', 'size', 'rules'].map((k) => file(skill.files[k]))); const rules = rm.default || rm.rules;
      const { views, days } = await pageViews(o, { domain: page.domain, path: page.path, fetch, endpoint: job.endpoint, progress });
      if (!views.length) return { error: `no views of ${page.domain}${page.path} in the last ${days} days` };
      return { data: cohortsData(o, sz, rules, views, { skill, domain: page.domain, days }) }; }
    if (skill.kind === 'browser-module') { const optel = await load(client); const m = await file(skill.files.module); const fn = m.run || m.default?.run; if (typeof fn !== 'function') return { error: 'The skill\'s module exports no run().' };
      const opt = { ...optel, loadBundles: (o = {}) => optel.loadBundles({ ...o, domain: page.domain, org: undefined, domainKey: HELD, fetch, ...(job.endpoint ? { endpoint: job.endpoint } : {}) }) };
      const r = await fn({ page: { domain: page.domain, path: page.path }, optel: opt, progress: (t) => progress?.(String(t || '').slice(0, 160)) }); return { result: { findings: Array.isArray(r?.findings) ? r.findings : [] } }; }
    return { error: `Stardust does not run skills of the kind ${skill.kind}.` };
  }
  // in the Worker: a job in, its result out; every fetch asked of the background (through the sandbox page and the offscreen document)
  if (typeof importScripts === 'function' && typeof self !== 'undefined' && typeof self.postMessage === 'function') {
    const waiting = new Map(); let n = 0;
    const fetch = (url) => new Promise((ok) => { n += 1; waiting.set(n, ok); self.postMessage({ fetch: { n, url: String(url) } }); })
      .then((a) => new Response(a.text ?? '', { status: a.status || 502, headers: { 'content-type': 'application/json' } }));
    self.onmessage = async (e) => { const d = e.data || {};
      if (d.fetched) { const ok = waiting.get(d.fetched.n); waiting.delete(d.fetched.n); ok?.(d.fetched); return; }
      if (!d.job) return; let client = null;
      try { if (d.client) client = URL.createObjectURL(new Blob([d.client], { type: 'text/javascript' }));
        self.postMessage({ done: await run(d.job, { client, fetch, progress: (t) => self.postMessage({ progress: t }) }) }); }
      catch (x) { self.postMessage({ done: { error: String(x?.message || x).slice(0, 300) } }); } };
  }
  return { HELD, pageViews, cohortsData, run, moduleLoader };
}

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
// OpTel read, for real, on any page: pull the domain's bundles for the page's path (server-side, with the domain key
// stored per domain), and return what the browser needs to place them on the page: facts, plus one compact record per
// view of what it saw and clicked. Placing on the layout and deciding the issues happen after (overlay + optel/issues).
import * as O from './vendor/optel-client.js';

// where a page's usage data comes from: its own host and path, unless a source (profiles, registry.mjs) says it reads another site's
export function dataSource(pageUrl, sources = []) {
  let u; try { u = new URL(pageUrl); } catch { return null; }
  const copy = sources.find((c) => c.match(u));
  return { domain: copy ? copy.domain : u.hostname, path: copy?.path || O.normalizePath(u.pathname).replace(/\.html$/, ''), locales: !!copy?.locales, hourly: !!copy?.hourly, minDays: copy?.minDays || 0, mapped: !!copy };
}
// the site a page belongs to, for the memory across pages (memory.mjs): the domain its data comes from, or the site its host is said to be
export function siteOf(pageUrl, { sources = [], sites = [] } = {}) { const src = dataSource(pageUrl, sources); if (!src) return null; if (src.mapped) return src.domain;
  const host = new URL(pageUrl).hostname; return sites.find((x) => x.match.test(host))?.site || src.domain; }
const keyOf = (domain) => `optelkey:${domain}`;
export const hasKey = async (ctx, domain) => !!(await ctx.store.get(keyOf(domain)));
export async function saveKey(ctx, domain, key) {
  if (!/^[a-z0-9.-]+$/i.test(domain || '') || !/^[A-Za-z0-9-]{20,80}$/.test(key || '')) throw new Error('That does not look like a domain key.');
  // check it before keeping it: one hourly file, 403 = wrong key
  const d = new Date(Date.now() - 2 * 3600e3); const r = await fetch(O.bundleUrl({ domain, domainKey: key, date: d, granularity: 'hour' }));
  if (r.status === 403 || r.status === 401) throw new Error(`The key is not valid for ${domain}.`);
  await ctx.store.put(keyOf(domain), { key, at: new Date().toISOString() });
}

const CPS = ['viewmedia', 'viewblock', 'click', 'formsubmit', 'fill', 'enter', 'consent', 'cwv-lcp', 'cwv-inp', 'cwv-cls', 'navigate', 'error', 'top', 'utm', 'paid', 'email'];
// the same page on AEM Sites (/x.html) and on Edge Delivery (/x) is one path
const samePath = (p) => O.normalizePath(p).replace(/\.html$/, '');
const base = (u) => { try { return decodeURIComponent(String(u || '').replace(/[?#].*$/, '').split('/').pop()); } catch { return String(u || ''); } };
const LOCALE = /^\/[a-z]{2}(_[a-z]{2})?(?=\/)/;

// one pull, streamed: a progress event as each file arrives; the page's bundles land in `into`; returns the failure, if any
// (an hourly pull counts the views read so far as they stand for all the page's views, not the ones kept)
async function* pull(opts, into, ev) {
  const q = []; let wake = null; let finished = false; let fail = null;
  const p = O.loadBundles({ ...opts, checkpoints: CPS, keep: false,
    onChunk: (kept, { done, total }) => { into.push(...kept); q.push({ type: 'progress', ...ev, ...(ev.unit === 'hour' && { views: Math.round(O.viewsOf(into)) }), done, total, kept: into.length }); wake?.(); } })
    .catch((e) => { fail = e; }).finally(() => { finished = true; wake?.(); });
  while (!finished || q.length) { if (!q.length) await new Promise((r) => { wake = r; }); wake = null; while (q.length) yield q.shift(); }
  await p; return fail;
}
// a very large site thins its daily files out (one kept view stands for tens of thousands); its hourly files keep about 1 in 100
const thin = (views) => { const w = views.map((b) => b.weight).sort((a, b) => a - b); return views.length < 120 && w.length > 0 && w[Math.floor(w.length / 2)] >= 1000; };

// stream: {type:'progress', done, total, kept}, then {type:'pack', pack}
export function read(ctx, { domain, path, locales, hourly, minDays = 0, force }) {
  return { stream: (async function* () {
    const stored = await ctx.store.get(keyOf(domain)); if (!stored) { yield { type: 'error', message: 'nokey' }; return; }
    const cacheKey = `optelpack3:${domain}${path}`; // 3: each visit names where it came from (a)
    const cached = !force && await ctx.store.get(cacheKey);
    // an hourly read is slow (minutes): it is kept for a day
    if (cached && Date.now() - new Date(cached.at) < (cached.hourly ? 24 : 6) * 3600e3) { yield { type: 'cached', at: cached.at }; yield { type: 'pack', pack: cached }; return; }
    const here = (p) => { const s = samePath(p); return (locales ? s.replace(LOCALE, '') : s) === path; };
    const src = { domain, domainKey: stored.key, filter: (b) => here(O.pathOf(b)) };
    const bundles = []; let days = 30; let fail = null;
    if (!hourly) for (const range of [{ days: 30, last: '30d' }, { days: 90, start: new Date(Date.now() - 90 * 86400e3), end: new Date(Date.now() - 30 * 86400e3) }]) {
      if (range.days === 90 && (O.realViews(bundles).length >= 120 || thin(O.realViews(bundles)))) break; // enough views in 30 days (or a thinned site: hourly below)
      if (range.days === 90) yield { type: 'widen', days: 90, views: O.realViews(bundles).length };
      days = range.days; fail = yield* pull({ ...src, last: range.last, start: range.start, end: range.end, granularity: 'day' }, bundles, { days: range.days }); if (fail) break;
    }
    // hour by hour, a day at a time back from now, until the page has enough views (two weeks at most)
    const byHour = !fail && (hourly || thin(O.realViews(bundles)));
    if (byHour) { bundles.length = 0; days = 0;
      // (a page read on one device wants more than 120 views in total: minDays asks for at least that many days)
      for (let d = 0; d < 14 && (d < minDays || O.realViews(bundles).length < 120); d += 1) { const end = new Date(Date.now() - 3600e3 - d * 86400e3);
        fail = yield* pull({ ...src, start: new Date(end - 23 * 3600e3), end, granularity: 'hour' }, bundles, { days: d + 1, unit: 'hour' }); if (fail) break; days = d + 1; } }
    if (fail) { yield { type: 'error', message: fail.status === 403 ? 'The stored key no longer works for this domain.' : String(fail.message || fail).slice(0, 200) }; return; }
    const views = O.realViews(bundles);
    const byDev = {}; for (const b of views) { const d = O.device(b); byDev[d] = (byDev[d] || 0) + b.weight; }
    const total = Object.values(byDev).reduce((a, b) => a + b, 0) || 1;
    // one pack per device: what each device's views saw and clicked, and that device's facts
    const make = (device) => {
      const dv = views.filter((b) => O.device(b) === device);
      // a dictionary of strings keeps the per-view records small
      const dict = []; const idx = new Map(); const id = (s) => { const k = String(s ?? ''); if (!idx.has(k)) { idx.set(k, dict.length); dict.push(k); } return idx.get(k); };
      const recs = dv.map((b) => ({ w: b.weight,
        m: [...new Set(O.events(b, 'viewmedia').map((e) => id(base(e.target))))],
        b: [...new Set(O.events(b, 'viewblock').map((e) => id(e.source)))],
        c: O.events(b, 'click').map((e) => { let t = e.target ? String(e.target).replace(/^https?:\/\/[^/]+/, '') : ''; if (locales) t = t.replace(LOCALE, ''); return [id(e.source), id(t), O.classifyClick(e) === 'consent' ? 1 : 0]; }),
        f: O.has(b, 'formsubmit') ? 2 : O.has(b, 'fill') ? 1 : 0, v: O.isVisit(b) ? 1 : 0, a: O.isVisit(b) ? id(O.classifyAcquisition(b).label) : -1 }));
      const visits = dv.filter(O.isVisit); const acq = {}; visits.forEach((b) => { const c = O.classifyAcquisition(b); const k = c.label + (c.utm?.utm_campaign ? ` [${c.utm.utm_campaign}]` : ''); acq[k] = (acq[k] || 0) + b.weight; });
      const vw = O.weightOf(visits) || 1; const W = O.weightOf(dv) || 1;
      const p75 = (m) => { const v = dv.flatMap((b) => O.events(b, `cwv-${m}`).slice(0, 1).map((e) => e.value)).sort((a, b) => a - b); return v.length ? { p75: v[Math.floor(v.length * 0.75)], n: v.length } : null; };
      return { device, deviceShare: +((byDev[device] || 0) / total).toFixed(3), bundles: dv.length, estViews: Math.round(O.weightOf(dv)), estVisits: Math.round(O.weightOf(visits)),
        channels: Object.entries(acq).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => ({ key: k, share: +(v / vw).toFixed(3) })),
        bounce: +(visits.filter((b) => !O.events(b, 'click').some((e) => O.classifyClick(e) !== 'consent')).length / (visits.length || 1)).toFixed(3),
        consentShown: +(O.weightOf(dv.filter((b) => (O.firstEvent(b, 'consent') || {}).target === 'show')) / W).toFixed(3),
        cwv: { lcp: p75('lcp'), inp: p75('inp'), cls: p75('cls') }, dict, views: recs };
    };
    const pack = { at: new Date().toISOString(), domain, path, days, hourly: byHour, total: views.length, byDevice: { mobile: make('mobile'), desktop: make('desktop') } };
    await ctx.store.put(cacheKey, pack);
    yield { type: 'pack', pack };
  })() };
}

// a section by the first part of its selector: the tab set a tab panel belongs to, price cards as one, the site's chrome left out
const SITE_V = 2;
const CHECKOUT = /:\/\/commerce\.|\/checkout\b|\/cart\b/;
const sectionOf = (src) => { const s = String(src || '').replace(/^#main-content\s+/, '').trim();
  if (!s || s === 'undefined' || /^(nav|header|footer|dialog|form\.search|\.global-navigation|account-tooltip|sp-sidenav)\b/.test(s)) return null;
  if (/^(mas-|merch)/.test(s)) return 'price cards';
  const h = s.split(/\s+/)[0]; if (!/^[#.]/.test(h)) return null;
  const tab = /^#tab-panel-(.+)-\d+$/.exec(h); return tab ? `#tabs-${tab[1]}` : h; };

// The whole site, for OpTel's questions beyond this page: 30 days of every page of the domain, aggregated per page as the
// days arrive (nothing raw is kept), cached 6 h. Per page: views, devices, visits, bounces, clicked targets, forms (seen /
// filled / submitted), its sections (views that saw each, clicked in it, went on to checkout from it), where visitors came
// from and went next, Core Web Vitals. Top 400 pages, plus every page with 10 sampled views or a form.
export function siteRead(ctx, { domain, hourly, force }) {
  return { stream: (async function* () {
    const stored = await ctx.store.get(keyOf(domain)); if (!stored) { yield { type: 'error', message: 'nokey' }; return; }
    const cacheKey = `optelsite:${domain}`;
    const cached = !force && await ctx.store.get(cacheKey);
    if (cached?.v === SITE_V && Date.now() - new Date(cached.at) < (hourly ? 24 : 6) * 3600e3) { yield { type: 'site', site: cached, cached: true }; return; }
    // a very large site: its daily files keep too few views, so its last 3 days hour by hour (kept a day)
    const span = hourly ? { start: new Date(Date.now() - 72 * 3600e3), end: new Date(Date.now() - 3600e3), granularity: 'hour' } : { last: '30d', granularity: 'day' };
    const pages = {}; let viewsTotal = 0;
    const P = (p) => (pages[p] = pages[p] || { v: 0, n: 0, mob: 0, visits: 0, bounces: 0, buy: 0, clicks: {}, forms: {}, sec: {}, prev: {}, next: {}, from: {}, lcp: [], inp: [] });
    const inc = (o, k, w) => { if (k) o[k] = (o[k] || 0) + w; };
    const formOf = (sel) => (/(?:^|\s)(form(?:[#.][^\s]+)?)(?=\s|$)/.exec(sel || '') || [])[1] || null; // as in O.formReport
    const host = (u) => { try { return new URL(u).hostname; } catch { return ''; } };
    const add = (b) => { const p = samePath(O.pathOf(b)); if (!p) return; const e = P(p); const w = b.weight || 1; viewsTotal += w;
      e.v += w; e.n += 1; if (O.device(b) === 'mobile') e.mob += w;
      if (O.isVisit(b)) { e.visits += w; if (!O.events(b, 'click').some((c) => O.classifyClick(c) !== 'consent')) e.bounces += w; }
      for (const c of O.events(b, 'click')) { if (O.classifyClick(c) === 'consent') continue; inc(e.clicks, c.target ? String(c.target).replace(/^https?:\/\/[^/]+/, '').replace(/\.html(?=$|[?#])/, '') : `(no link) ${String(c.source || '').slice(-40)}`, w); }
      // sections: seen (once per view), clicked in, and a click on to checkout; price cards report clicks only
      const sc = (k) => (e.sec[k] = e.sec[k] || { s: 0, n: 0, c: 0, k: 0 });
      new Set(O.events(b, 'viewblock').map((x) => sectionOf(x.source)).filter(Boolean)).forEach((k) => { sc(k).s += w; sc(k).n += 1; });
      const cl = O.events(b, 'click').filter((x) => O.classifyClick(x) !== 'consent');
      new Set(cl.map((x) => sectionOf(x.source)).filter(Boolean)).forEach((k) => { sc(k).c += w; });
      const bought = cl.filter((x) => CHECKOUT.test(String(x.target || ''))); if (bought.length) e.buy += w;
      new Set(bought.map((x) => sectionOf(x.source)).filter(Boolean)).forEach((k) => { sc(k).k += w; });
      const fm = (k) => (e.forms[k] = e.forms[k] || { seen: 0, fill: 0, submit: 0 });
      const seen = new Set(O.events(b, 'viewblock').map((x) => formOf(x.source)).filter(Boolean)); seen.forEach((k) => { fm(k).seen += w; });
      const filled = O.events(b, 'fill').map((x) => formOf(x.source)).find(Boolean) || (O.has(b, 'fill') ? [...seen][0] || 'form' : null); if (filled) fm(filled).fill += w;
      if (O.has(b, 'formsubmit')) fm(formOf(O.firstEvent(b, 'formsubmit').source) || filled || [...seen][0] || 'form').submit += w;
      if (O.isVisit(b)) inc(e.from, O.classifyAcquisition(b).label, w);
      const nav = O.firstEvent(b, 'navigate')?.source; if (nav && host(nav) === domain) { const from = samePath(O.pathOf({ url: nav })); inc(e.prev, from, w); inc(P(from).next, p, w); }
      const l = O.firstEvent(b, 'cwv-lcp')?.value; if (l != null && e.lcp.length < 400) e.lcp.push(l); const i = O.firstEvent(b, 'cwv-inp')?.value; if (i != null && e.inp.length < 400) e.inp.push(i); };
    const q = []; let wake = null; let finished = false; let fail = null;
    const p = O.loadBundles({ domain, domainKey: stored.key, ...span, checkpoints: [...CPS], keep: false,
      onChunk: (kept, { done, total }) => { for (const b of O.realViews(kept)) add(b); q.push({ type: 'progress', done, total }); wake?.(); } })
      .catch((e) => { fail = e; }).finally(() => { finished = true; wake?.(); });
    while (!finished || q.length) { if (!q.length) await new Promise((r) => { wake = r; }); wake = null; while (q.length) yield q.shift(); }
    await p; if (fail) { yield { type: 'error', message: fail.status === 403 ? 'The stored key no longer works for this domain.' : String(fail.message || fail).slice(0, 200) }; return; }
    const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, w]) => [k, Math.round(w)]);
    const p75 = (a) => (a.length ? a.sort((x, y) => x - y)[Math.floor(a.length * 0.75)] : null);
    const ranked = Object.entries(pages).sort((a, b) => b[1].v - a[1].v);
    const keep = ranked.filter(([, e], i) => i < 400 || e.n >= 10 || Object.keys(e.forms).length);
    const site = { v: SITE_V, at: new Date().toISOString(), domain, days: hourly ? 3 : 30, views: Math.round(viewsTotal), pageCount: ranked.length,
      pages: Object.fromEntries(keep.map(([path, e]) => [path, { views: Math.round(e.v), sampled: e.n, mobile: +(e.mob / (e.v || 1)).toFixed(2), visits: Math.round(e.visits), bounce: e.visits ? +(e.bounces / e.visits).toFixed(2) : null,
        checkout: Math.round(e.buy), sections: Object.fromEntries(Object.entries(e.sec).sort((a, b) => (b[1].s - a[1].s) || (b[1].c - a[1].c)).slice(0, 14).map(([k, x]) => [k, { seen: Math.round(x.s), sampled: x.n, clicked: Math.round(x.c), checkout: Math.round(x.k) }])),
        clicks: top(e.clicks, 6), from: top(e.from, 3), prev: top(e.prev, 4), next: top(e.next, 4), lcp: p75(e.lcp), inp: p75(e.inp),
        forms: Object.fromEntries(Object.entries(e.forms).map(([k, f]) => [k, { seen: Math.round(f.seen), filled: Math.round(f.fill), submitted: Math.round(f.submit) }])) }])) };
    await ctx.store.put(cacheKey, site);
    yield { type: 'site', site };
  })() };
}

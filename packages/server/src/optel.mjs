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
// OpTel read, for real, on any page: where a page's data comes from, its domain key (stored per domain), and the read of its bundles on the
// server, the fallback when there is no extension (with one, the extension's background reads the same pack: optel-pack.mjs). What the
// browser needs to place the views on the page: facts, plus one compact record per view of what it saw and clicked. Placing on the layout
// and deciding the issues happen after (overlay + optel/issues).
import * as O from './vendor/optel-client.js';
import { CPS, samePath, readPack } from './optel-pack.mjs';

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

// the pack's read (optel-pack.mjs), run here when the browser cannot: with the key kept per domain, the pack cached a few hours
// stream: {type:'progress', done, total, kept}, then {type:'pack', pack}
export function read(ctx, { domain, path, locales, hourly, minDays = 0, force }) {
  return { stream: (async function* () {
    const stored = await ctx.store.get(keyOf(domain)); if (!stored) { yield { type: 'error', message: 'nokey' }; return; }
    const cacheKey = `optelpack3:${domain}${path}`; // 3: each visit names where it came from (a)
    const cached = !force && await ctx.store.get(cacheKey);
    // an hourly read is slow (minutes): it is kept for a day
    if (cached && Date.now() - new Date(cached.at) < (cached.hourly ? 24 : 6) * 3600e3) { yield { type: 'cached', at: cached.at }; yield { type: 'pack', pack: cached }; return; }
    const r = yield* readPack({ domain, path, locales, hourly, minDays, domainKey: stored.key });
    if (r.error) { yield { type: 'error', message: r.status === 403 ? 'The stored key no longer works for this domain.' : r.error }; return; }
    await ctx.store.put(cacheKey, r.pack);
    yield { type: 'pack', pack: r.pack };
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

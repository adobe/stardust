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
// A page's Optel read as a pack: its bundles pulled (30 days, else 90, else hour by hour for a very large site) and turned into what the
// data view (signals.mjs) and Fix the page need: per device, its facts and one compact record per view of what it saw and clicked. Plain
// JavaScript, run by both paths (BROWSER.md, step 3): the extension's background reads it with the key it holds (ops.js, the bundles fetched
// there), the server reads it with the key it keeps when there is no extension (optel.mjs read). Neither the key nor the fetch is chosen here.
import * as O from './vendor/optel-client.js';

export const CPS = ['viewmedia', 'viewblock', 'click', 'formsubmit', 'fill', 'enter', 'consent', 'cwv-lcp', 'cwv-inp', 'cwv-cls', 'navigate', 'error', 'top', 'utm', 'paid', 'email'];
// the same page on AEM Sites (/x.html) and on Edge Delivery (/x) is one path
export const samePath = (p) => O.normalizePath(p).replace(/\.html$/, '');
export const LOCALE = /^\/[a-z]{2}(_[a-z]{2})?(?=\/)/;
// whether a bundle's path is the page's (a source with locales reads every locale's copy of it as one page)
export const pageMatch = ({ path, locales }) => (p) => { const s = samePath(p); return (locales ? s.replace(LOCALE, '') : s) === path; };
const base = (u) => { try { return decodeURIComponent(String(u || '').replace(/[?#].*$/, '').split('/').pop()); } catch { return String(u || ''); } };

// one pull, streamed: a progress event as each file arrives; the page's bundles land in `into`; returns the failure, if any
// (a file that did not come is passed over, and counted in `missed`: with no view in the others, the read has not found that there are none)
// (an hourly pull counts the views read so far as they stand for all the page's views, not the ones kept)
async function* pull(opts, into, ev, missed) {
  const q = []; let wake = null; let finished = false; let fail = null;
  const p = O.loadBundles({ ...opts, checkpoints: CPS, keep: false,
    onChunk: (kept, { done, total }) => { into.push(...kept); q.push({ type: 'progress', ...ev, ...(ev.unit === 'hour' && { views: Math.round(O.viewsOf(into)) }), done, total, kept: into.length }); wake?.(); } })
    .then((r) => { missed.files += r.failed.length; missed.of += r.files; }, (e) => { fail = e; }).finally(() => { finished = true; wake?.(); });
  while (!finished || q.length) { if (!q.length) await new Promise((r) => { wake = r; }); wake = null; while (q.length) yield q.shift(); }
  await p; return fail;
}
// a very large site thins its daily files out (one kept view stands for tens of thousands); its hourly files keep about 1 in 100
const thin = (views) => { const w = views.map((b) => b.weight).sort((a, b) => a - b); return views.length < 120 && w.length > 0 && w[Math.floor(w.length / 2)] >= 1000; };

// The read, streamed: { type: 'progress', done, total, kept, days, unit?, views? } and { type: 'widen', days, views } as it goes; it returns
// { pack } or { error, status } (status 403: the key no longer works). `fetch` and `endpoint` are where the bundles come from (the bundler by
// default); `domainKey` the key, or what the fetch replaces with it.
export async function* readPack({ domain, path, locales = false, hourly = false, minDays = 0, domainKey, fetch, endpoint }) {
  const here = pageMatch({ path, locales });
  const src = { domain, domainKey, filter: (b) => here(O.pathOf(b)), ...(fetch ? { fetch } : {}), ...(endpoint ? { endpoint } : {}) };
  const bundles = []; let days = 30; let fail = null; const missed = { files: 0, of: 0 };
  if (!hourly) for (const range of [{ days: 30, last: '30d' }, { days: 90, start: new Date(Date.now() - 90 * 86400e3), end: new Date(Date.now() - 30 * 86400e3) }]) {
    if (range.days === 90 && (O.realViews(bundles).length >= 120 || thin(O.realViews(bundles)))) break; // enough views in 30 days (or a thinned site: hourly below)
    if (range.days === 90) yield { type: 'widen', days: 90, views: O.realViews(bundles).length };
    days = range.days; fail = yield* pull({ ...src, last: range.last, start: range.start, end: range.end, granularity: 'day' }, bundles, { days: range.days }, missed); if (fail) break;
  }
  // hour by hour, a day at a time back from now, until the page has enough views (two weeks at most)
  const byHour = !fail && (hourly || thin(O.realViews(bundles)));
  if (byHour) { bundles.length = 0; days = 0; Object.assign(missed, { files: 0, of: 0 });
    // (a page read on one device wants more than 120 views in total: minDays asks for at least that many days)
    for (let d = 0; d < 14 && (d < minDays || O.realViews(bundles).length < 120); d += 1) { const end = new Date(Date.now() - 3600e3 - d * 86400e3);
      fail = yield* pull({ ...src, start: new Date(end - 23 * 3600e3), end, granularity: 'hour' }, bundles, { days: d + 1, unit: 'hour' }, missed); if (fail) break; days = d + 1; } }
  if (fail) return { error: String(fail.message || fail).slice(0, 200), status: fail.status || 0 };
  return { pack: { ...packOf(O.realViews(bundles), { domain, path, days, hourly: byHour, locales }), ...(missed.files ? { unread: missed } : {}) } };
}

// the page's views as a pack: one part per device, what each device's views saw and clicked, and that device's facts
export function packOf(views, { domain, path, days, hourly = false, locales = false }) {
  const byDev = {}; for (const b of views) { const d = O.device(b); byDev[d] = (byDev[d] || 0) + b.weight; }
  const total = Object.values(byDev).reduce((a, b) => a + b, 0) || 1;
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
  return { at: new Date().toISOString(), domain, path, days, hourly, total: views.length, byDevice: { mobile: make('mobile'), desktop: make('desktop') } };
}

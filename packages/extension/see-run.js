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
// Stardust — what a look at a set's drafts does, step by step (FEEDBACK F31): the page opened at each width, each draft drawn on it, the gate's
// measures, the new pieces close up, the pages in pictures. It asks the page's side (see-frame.js: the overlay's own drawing and measuring
// code) through an env that opens one page at a time, so two routes run the same steps: the offscreen document's hidden frames (see-host.js)
// and, when a page cannot be seen there, a background tab under Chrome's screenshot command (see.js). Nothing here knows which.
//   env.open(url, dev) → { call(fn, args, ms), grow(height, width: the device's own when not given), picture(rects, max), reload(), close() }, or throws Blocked; env.parallel: it can hold
//     two pages at once; env.pause: how it waits (tests)
//   job: { url, made, base, drafts: [{ slug, draft, html | url, from, looks, blocks }], gate, review: { pieces, total, each }, original: { pictures, phone },
//          block: { name, pages: [{ url, label }], looks, revisions, js } }
export const WIDTHS = { desktop: 1440, phone: 390 }; export const HEIGHTS = { desktop: 900, phone: 844 };
// a second desktop width, where two sections that begin at the same edge at the first by chance do not (their side rooms grow apart)
export const WIDER = 1680;
// the most a page's frame grows to (a page longer than this is measured and pictured to here)
export const TALLEST = 16000;
// how much of a page one picture holds, at each width: more than a screen, still readable once scaled for the model
const WINDOW = { desktop: 1600, phone: 1700 };

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

// the page cannot be seen this way (it refuses, it is behind a login, it is not the site's): the caller takes another route
// (refused: it did not open at all, as a site that will not be framed; else it opened and is another page, as a sign-in)
export class Blocked extends Error { constructor(why, refused = false) { super(why); this.blocked = true; this.refused = refused; } }

// a page's pictures: its whole height in up to n windows, spread from its top to its bottom
export function slicesOf(height, dev, n) { const W = WIDTHS[dev]; const win = WINDOW[dev]; const h = Math.max(1, Math.min(TALLEST, Math.round(height)));
  if (h <= win * 1.15) return [{ part: 'the whole page', rect: { x: 0, y: 0, w: W, h } }]; const k = Math.max(1, Math.min(n, Math.ceil(h / win)));
  return Array.from({ length: k }, (_, i) => ({ part: i === 0 ? 'the top' : i === k - 1 ? 'the bottom' : 'further down', rect: { x: 0, y: k === 1 ? 0 : Math.round((i * (h - win)) / (k - 1)), w: W, h: win } })); }
// of a page's pictures, the few there is room for: its top, its bottom, then what lies between
export function pick(list, per) { if (list.length <= per) return list; if (per <= 1) return list.slice(0, 1);
  const idx = Array.from({ length: per }, (_, i) => Math.round((i * (list.length - 1)) / (per - 1))); return [...new Set(idx)].map((i) => list[i]); }

// one page opened at a width and made ready: the site's own page (asked again once when another answers: a proxy's "too many requests"),
// the draft drawn on it (or a written variant dressed with the set's new looks and blocks), its pictures in, as tall as it is
async function opened(env, url, dev, d, made, base = false) { const f = await env.open(url, dev);
  try { let st = await f.call('state', env.next ? { next: true } : {}, 20000); if (!st.site) { await (env.pause || pause)(3000); await f.reload(); st = await f.call('state', env.next ? { next: true } : {}, 20000); }
    if (!st.site) throw new Blocked(`the hidden frame shows another page than the site's${st.title ? ` ("${st.title}")` : ''}`);
    // a page that came without a block's styles or code (its host refused a file) is not looked at: the page's side asks for what it lacks
    // again (twice at most); still without them, a draft is not checked and says why, and the page drafts were made from ends the look here
    const whole = (r) => { env.again = (env.again || 0) + (r.again || 0); return r; };
    if (d?.html) { const r = whole(await f.call('draw', { html: d.html, made }, 90000)); if (!r.drawn) { if (r.unstyled && base) throw new Blocked(`the page could not be drawn whole in a hidden frame (${r.why})`); return { f, error: r.why || 'its frame shows the page without the draft' }; } }
    else if (made?.looks?.length || made?.blocks?.length) await f.call('dress', { made }, 20000);
    const rd = whole(await f.call('ready', {}, 90000)); if (rd.unstyled) { if (base) throw new Blocked(`the page could not be drawn whole in a hidden frame (${rd.unstyled})`); return { f, error: rd.unstyled }; }
    let h = rd.height; for (let i = 0; i < 2; i += 1) { await f.grow(Math.min(TALLEST, h)); const h2 = (await f.call('grown', {}, 30000)).height; if (Math.abs(h2 - h) < 24) { h = h2; break; } h = h2; }
    return { f, height: Math.min(TALLEST, h) }; }
  catch (e) { await f.close().catch(() => {}); throw e; } }

// A block's change on the pages it is on, before its code is saved: each page at each width, the change put on it there, what its pieces
// show. A page that is not the site's in the frame is said for that page; the others are still checked
async function runBlock(b, env, say) { const out = {};
  for (const pg of b.pages) { const got = { instances: 0, replayed: 0, findings: [] }; say(`Checking the ${b.name} block on ${pg.label || 'its page'}…`);
    // (both widths at once where the route can hold two pages, as the offscreen document can: half the wait)
    const at = async (dev) => { const f = await env.open(pg.url, dev);
      try { let st = await f.call('state', env.next ? { next: true } : {}, 20000); if (!st.site) { await (env.pause || pause)(3000); await f.reload(); st = await f.call('state', env.next ? { next: true } : {}, 20000); } if (!st.site) throw new Blocked(`the hidden frame shows another page than the site's${st.title ? ` ("${st.title}")` : ''}`);
        // (a screen 900 px high at both widths, as the frame the Save code card checks on when there is no extension)
        await f.grow(900); const r = await f.call('blockCheck', { block: b.name, looks: b.looks, revisions: b.revisions, js: b.js, dev, label: pg.label || '' }, 90000);
        return r; }
      finally { await f.close().catch(() => {}); } };
    const [desk, phone] = env.parallel ? await Promise.all([at('desktop'), at('phone')]) : [await at('desktop'), await at('phone')];
    got.instances = desk.instances; got.replayed = desk.replayed; got.findings = [...new Set([...(desk.findings || []), ...(phone.findings || [])])]; out[pg.url] = got; }
  return out; }

// Everything asked of a set's drafts in one pass: at each width the page they were made from, then each draft, opened once, for the gate and
// the review alike. Where the route can hold two pages (env.parallel) both widths go at the same time; what did not come whole that way (a
// site's proxy refuses many requests at once) is asked for once more, one page at a time
export async function runSee(job, env) { const t0 = Date.now(); env.again = 0; env.next = job.next === true; const say = env.progress || (() => {}); const out = {}; const rv = job.review || null; const made = job.made || { looks: [], blocks: [] };
  if (job.block) { out.block = await runBlock(job.block, env, say); if (!job.gate && !rv && !job.original) { out.ms = Date.now() - t0; return out; } }
  const all = job.drafts || []; const devs = job.gate || (rv && rv.pieces) || job.original?.phone || job.original?.sizes || rv?.sizes ? ['desktop', 'phone'] : ['desktop'];
  const verb = job.gate && !rv ? 'Checking' : 'Looking at'; const what = all.length ? `the draft${all.length === 1 ? '' : 's'}` : 'the page';
  // one width: what the gate, the review and the page itself give there (room: how many of the pieces are pictured)
  const width = async (dev, drafts, room) => { const got = { gate: {}, pieces: [], measured: {}, pagePics: {}, original: null, sizes: {} }; let pics = 0;
    // the page they were made from (the original, or the variant they start from), at this width
    const base = await opened(env, job.base?.url || job.url, dev, job.base?.html ? job.base : null, job.base?.made, true); let orig = [], loads = [], own = {};
    try { if (base.error) throw new Blocked(`the page these were made from could not be drawn in a hidden frame (${base.error})`);
      if (rv?.sizes || job.original?.sizes) got.base = await base.f.call('sizes', {}, 20000).catch(() => null);
      if (job.gate) { orig = await base.f.call('gateOrig', {}, 30000); loads = await base.f.call('gateLoads', {}, 10000); }
      if (rv && dev === 'desktop' && drafts.length) own = await base.f.call('measured', { labels: drafts.map((d) => d.slug), ...(rv.joins ? { joins: true } : {}) }, 30000);
      if (rv?.joins && dev === 'phone' && drafts.length) own = await base.f.call('measured', { labels: drafts.map((d) => `${d.slug} (phone)`), tight: true }, 30000);
      // the page itself in pictures: on a desktop, and on a phone too when asked
      if (job.original && (dev === 'desktop' || job.original.phone)) { const sl = slicesOf(base.height, dev, job.original.pictures || 3); const data = await base.f.picture(sl.map((s) => s.rect), 1000); got.original = sl.map((s, i) => ({ part: s.part, data: data[i] })).filter((x) => x.data); } }
    finally { await base.f.close().catch(() => {}); }
    for (const d of drafts) { const fr = await opened(env, d.url || job.url, dev, d.html ? d : null, made); const v = { slug: d.slug, draft: !!d.draft, from: d.from || null, looks: d.looks || [], blocks: d.blocks || [] };
      try { if (fr.error) { got.gate[d.slug] = { undrawn: true, undrawnWhy: fr.error }; continue; }
        if (rv?.sizes) got.sizes[d.slug] = await fr.f.call('sizes', {}, 20000).catch(() => null);
        if (job.gate) got.gate[d.slug] = await fr.f.call('gateOne', { v, made, dev, orig, loads }, 90000);
        if (!rv) continue;
        // its new pieces close up (measured always, pictured while there is room), then on a desktop the page in pictures and what is
        // measured on it and not on the page it was made from
        const pcs = rv.pieces ? await fr.f.call('pieces', { v, made, dev }, 60000) : []; const clips = [];
        for (const pc of pcs) { const rec = { slug: d.slug, dev, what: pc.what, findings: pc.findings || [] }; got.pieces.push(rec); if (pics < room && pc.rect) { pics += 1; clips.push({ rect: pc.rect, rec }); } }
        const slices = dev === (d.on || 'desktop') && rv.each ? slicesOf(fr.height, dev, rv.each) : [];
        const data = clips.length || slices.length ? await fr.f.picture([...clips.map((c) => c.rect), ...slices.map((s) => s.rect)], 1000) : [];
        clips.forEach((c, i) => { if (data[i]) c.rec.data = data[i]; else pics -= 1; });
        if (slices.length) got.pagePics[d.slug] = slices.map((s, i) => ({ part: s.part, data: data[clips.length + i] })).filter((x) => x.data);
        if (dev === 'desktop') { const m = await fr.f.call('measured', { labels: [d.slug], ...(rv.joins ? { joins: true, news: v.blocks } : {}) }, 30000); const had = new Set(own[d.slug] || []); got.measured[d.slug] = (m[d.slug] || []).filter((x) => !had.has(x));
          if (rv.joins && v.blocks.length && !got.measured[d.slug].some((x) => /needs the same left edge/.test(x))) { await fr.f.grow(fr.height, WIDER); const l = `${d.slug} (on a window ${WIDER}px wide)`; const w = await fr.f.call('edges', { label: l, news: v.blocks }, 30000).catch(() => []); if (Array.isArray(w)) got.measured[d.slug].push(...w); await fr.f.grow(fr.height); } }
        else if (rv.joins) { const l = `${d.slug} (phone)`; const m = await fr.f.call('measured', { labels: [l], tight: true, news: v.blocks }, 30000); const had = new Set(own[l] || []); got.measured[d.slug] = (m[l] || []).filter((x) => !had.has(x)); }
        // (last: its new blocks' controls, each used once. A page that goes away under it, or takes too long, is only not said)
        if (rv.joins && v.blocks.length) { const bad = await fr.f.call('pressed', { v, made, dev }, 30000).catch(() => []); if (bad?.length) got.pieces.push({ slug: d.slug, dev, what: 'its controls', findings: bad }); } }
      finally { await fr.f.close().catch(() => {}); } }
    return got; };
  const most = rv?.pieces || 0; const at = {}; const pictured = () => Object.values(at).flatMap((g) => g.pieces).filter((p) => p.data).length;
  if (env.parallel && devs.length > 1) { say(`${verb} ${what} on a desktop and a phone…`); const r = await Promise.allSettled(devs.map((dev) => width(dev, all, most)));
    for (const x of r) if (x.status === 'rejected' && (!x.reason?.blocked || x.reason.refused)) throw x.reason;
    for (const [i, dev] of devs.entries()) { const g = r[i].value; const left = g ? all.filter((d) => g.gate[d.slug]?.undrawn) : all; if (g && !left.length) { at[dev] = g; continue; }
      say(`${verb} ${what} on a ${dev}, one page at a time…`); out.alone = (out.alone || 0) + 1; const g2 = await width(dev, left, most);
      // (kept in the order of the drafts)
      at[dev] = !g ? g2 : { ...g, gate: { ...g.gate, ...g2.gate }, pieces: all.flatMap((d) => [...g.pieces, ...g2.pieces].filter((p) => p.slug === d.slug)), measured: { ...g.measured, ...g2.measured }, pagePics: { ...g.pagePics, ...g2.pagePics }, sizes: { ...g.sizes, ...g2.sizes } }; } }
  else for (const dev of devs) { say(`${verb} ${what} on a ${dev}…`); at[dev] = await width(dev, all, most - pictured()); }
  if (job.gate) out.gate = Object.fromEntries(devs.map((dev) => [dev, at[dev].gate]));
  if (job.original) { if (at.desktop?.original) out.original = at.desktop.original; if (at.phone?.original) out.originalPhone = at.phone.original; }
  // the pieces' pictures: the desktop's first, no more than there is room for (two widths at once may each have taken as many)
  if (rv) { out.review = { pieces: devs.flatMap((dev) => at[dev].pieces), pages: [], measured: rv.joins && at.phone ? Object.fromEntries(all.map((d) => [d.slug, [...(at.desktop.measured[d.slug] || []), ...(at.phone.measured[d.slug] || [])]])) : at.desktop.measured }; let n = 0; for (const p of out.review.pieces) if (p.data && (n += 1) > most) delete p.data; }
  // each page's pictures, as many as there is room for beside the pieces'
  if (rv?.each) { const used = out.review.pieces.filter((p) => p.data).length; const per = Math.max(1, Math.min(rv.each, Math.floor((rv.total - used) / Math.max(1, all.length))));
    out.review.pages = all.map((d) => { const got = pick(at[d.on || 'desktop']?.pagePics[d.slug] || [], per); return { slug: d.slug, ...(d.on ? { on: d.on } : {}), pictures: got.map((x, i) => ({ data: x.data, part: got.length === 1 ? x.part : i === 0 ? 'the top' : i === got.length - 1 ? 'the bottom' : 'further down' })) }; }); }
  if (rv?.sizes || job.original?.sizes) out.sizes = Object.fromEntries(devs.map((dev) => [dev, { page: at[dev].base || null, drafts: at[dev].sizes || {} }]));
  if (env.again) out.again = env.again; // (pages asked for again because a block came without its styles or code)
  out.ms = Date.now() - t0; return out; }

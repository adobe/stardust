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
//   env.open(url, dev) → { call(fn, args, ms), grow(height), picture(rects, max), reload(), close() }, or throws Blocked
//   env.pause(ms): the wait before a page that came without a block's styles is asked for again (tests give their own)
//   job: { url, made, base, drafts: [{ slug, draft, html | url, from, looks, blocks }], gate, review: { pieces, total, each }, original: { pictures, phone },
//          block: { name, pages: [{ url, label }], looks, revisions, js } }
export const WIDTHS = { desktop: 1440, phone: 390 }; export const HEIGHTS = { desktop: 900, phone: 844 };
// the most a page's frame grows to (a page longer than this is measured and pictured to here)
export const TALLEST = 16000;
// how much of a page one picture holds, at each width: more than a screen, still readable once scaled for the model
const WINDOW = { desktop: 1600, phone: 1700 };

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
  try { for (let again = 0; ; again += 1) { let st = await f.call('state', {}, 20000); if (!st.site) { await new Promise((ok) => setTimeout(ok, 3000)); await f.reload(); st = await f.call('state', {}, 20000); }
      if (!st.site) throw new Blocked(`the hidden frame shows another page than the site's${st.title ? ` ("${st.title}")` : ''}`);
      // a page that came without a block's styles or code (its host refused a file once) is not looked at: asked for again, twice at most
      let unstyled = ''; let h = 0;
      if (d?.html) { const r = await f.call('draw', { html: d.html, made }, 60000); if (!r.drawn) { if (!r.unstyled) return { f, error: r.why || 'its frame shows the page without the draft' }; unstyled = r.why; } }
      else if (made?.looks?.length || made?.blocks?.length) await f.call('dress', { made }, 20000);
      if (!unstyled) { const rd = await f.call('ready', {}, 60000); h = rd.height; unstyled = rd.unstyled || ''; }
      if (unstyled) { if (again < 2) { env.again = (env.again || 0) + 1; await (env.pause || ((ms) => new Promise((ok) => setTimeout(ok, ms))))(again ? 5000 : 1500); await f.reload(); continue; }
        if (base) throw new Blocked(`the page could not be drawn whole in a hidden frame (${unstyled})`); return { f, error: unstyled }; }
      for (let i = 0; i < 2; i += 1) { await f.grow(Math.min(TALLEST, h)); const h2 = (await f.call('grown', {}, 30000)).height; if (Math.abs(h2 - h) < 24) { h = h2; break; } h = h2; }
      return { f, height: Math.min(TALLEST, h) }; } }
  catch (e) { await f.close().catch(() => {}); throw e; } }

// A block's change on the pages it is on, before its code is saved: each page at each width, the change put on it there, what its pieces
// show. A page that is not the site's in the frame is said for that page; the others are still checked
async function runBlock(b, env, say) { const out = {};
  for (const pg of b.pages) { const got = { instances: 0, replayed: 0, findings: [] }; say(`Checking the ${b.name} block on ${pg.label || 'its page'}…`);
    // (both widths at once where the route can hold two pages, as the offscreen document can: half the wait)
    const at = async (dev) => { const f = await env.open(pg.url, dev);
      try { let st = await f.call('state', {}, 20000); if (!st.site) { await new Promise((ok) => setTimeout(ok, 3000)); await f.reload(); st = await f.call('state', {}, 20000); } if (!st.site) throw new Blocked(`the hidden frame shows another page than the site's${st.title ? ` ("${st.title}")` : ''}`);
        // (a screen 900 px high at both widths, as the frame the Save code card checks on when there is no extension)
        await f.grow(900); const r = await f.call('blockCheck', { block: b.name, looks: b.looks, revisions: b.revisions, js: b.js, dev, label: pg.label || '' }, 90000);
        return r; }
      finally { await f.close().catch(() => {}); } };
    const [desk, phone] = env.parallel ? await Promise.all([at('desktop'), at('phone')]) : [await at('desktop'), await at('phone')];
    got.instances = desk.instances; got.replayed = desk.replayed; got.findings = [...new Set([...(desk.findings || []), ...(phone.findings || [])])]; out[pg.url] = got; }
  return out; }

export async function runSee(job, env) { const t0 = Date.now(); env.again = 0; const say = env.progress || (() => {}); const out = {}; const rv = job.review || null; const made = job.made || { looks: [], blocks: [] };
  if (job.block) { out.block = await runBlock(job.block, env, say); if (!job.gate && !rv && !job.original) { out.ms = Date.now() - t0; return out; } }
  const drafts = job.drafts || []; const devs = job.gate || (rv && rv.pieces) || job.original?.phone ? ['desktop', 'phone'] : ['desktop'];
  if (job.gate) out.gate = { desktop: {}, phone: {} }; if (rv) out.review = { pieces: [], pages: [], measured: {} }; let pics = 0; const pagePics = {};
  for (const dev of devs) { say(`${job.gate ? 'Checking' : 'Looking at'} ${drafts.length ? `the draft${drafts.length === 1 ? '' : 's'}` : 'the page'} on a ${dev}…`);
    // the page they were made from (the original, or the variant they start from), at this width
    const base = await opened(env, job.base?.url || job.url, dev, job.base?.html ? job.base : null, job.base?.made, true); let orig = [], loads = [], own = {};
    try { if (base.error) throw new Blocked(`the page these were made from could not be drawn in a hidden frame (${base.error})`);
      if (job.gate) { orig = await base.f.call('gateOrig', {}, 30000); loads = await base.f.call('gateLoads', {}, 10000); }
      if (rv && dev === 'desktop' && drafts.length) own = await base.f.call('measured', { labels: drafts.map((d) => d.slug) }, 30000);
      // the page itself in pictures: on a desktop, and on a phone too when asked
      if (job.original && (dev === 'desktop' || job.original.phone)) { const sl = slicesOf(base.height, dev, job.original.pictures || 3); const data = await base.f.picture(sl.map((s) => s.rect), 1000); out[dev === 'desktop' ? 'original' : 'originalPhone'] = sl.map((s, i) => ({ part: s.part, data: data[i] })).filter((x) => x.data); } }
    finally { await base.f.close().catch(() => {}); }
    for (const d of drafts) { const fr = await opened(env, d.url || job.url, dev, d.html ? d : null, made); const v = { slug: d.slug, draft: !!d.draft, from: d.from || null, looks: d.looks || [], blocks: d.blocks || [] };
      try { if (fr.error) { if (job.gate) out.gate[dev][d.slug] = { undrawn: true, undrawnWhy: fr.error }; continue; }
        if (job.gate) out.gate[dev][d.slug] = await fr.f.call('gateOne', { v, made, dev, orig, loads }, 90000);
        if (!rv) continue;
        // its new pieces close up (measured always, pictured while there is room), then on a desktop the page in pictures and what is
        // measured on it and not on the page it was made from
        const pcs = rv.pieces ? await fr.f.call('pieces', { v, made, dev }, 60000) : []; const clips = [];
        for (const pc of pcs) { const rec = { slug: d.slug, dev, what: pc.what, findings: pc.findings || [] }; out.review.pieces.push(rec); if (pics < rv.pieces && pc.rect) { pics += 1; clips.push({ rect: pc.rect, rec }); } }
        const slices = dev === 'desktop' && rv.each ? slicesOf(fr.height, dev, rv.each) : [];
        const data = clips.length || slices.length ? await fr.f.picture([...clips.map((c) => c.rect), ...slices.map((s) => s.rect)], 1000) : [];
        clips.forEach((c, i) => { if (data[i]) c.rec.data = data[i]; else pics -= 1; });
        if (slices.length) pagePics[d.slug] = slices.map((s, i) => ({ part: s.part, data: data[clips.length + i] })).filter((x) => x.data);
        if (dev === 'desktop') { const m = await fr.f.call('measured', { labels: [d.slug] }, 30000); const had = new Set(own[d.slug] || []); out.review.measured[d.slug] = (m[d.slug] || []).filter((x) => !had.has(x)); } }
      finally { await fr.f.close().catch(() => {}); } } }
  // each page's pictures, as many as there is room for beside the pieces'
  if (rv?.each) { const used = out.review.pieces.filter((p) => p.data).length; const per = Math.max(1, Math.min(rv.each, Math.floor((rv.total - used) / Math.max(1, drafts.length))));
    out.review.pages = drafts.map((d) => { const got = pick(pagePics[d.slug] || [], per); return { slug: d.slug, pictures: got.map((x, i) => ({ data: x.data, part: got.length === 1 ? x.part : i === 0 ? 'the top' : i === got.length - 1 ? 'the bottom' : 'further down' })) }; }); }
  if (env.again) out.again = env.again; // (pages asked for again because a block came without its styles or code)
  out.ms = Date.now() - t0; return out; }

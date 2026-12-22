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
// Signals (GENERATION.md C3): what visitors do on one page, as the creator sees it before stating an intent and as facts the agent cites.
// From an Optel pack (optel.mjs read): where visits come from, what they click and where they go (the flow, for a Sankey), what each
// block of the page gets (seen, clicked), the groups of visitors that behave differently enough to be worth a variant, and the default
// follow-up those groups suggest. Every number is a share of the page's sampled views, weighted as Optel weighs them.
// The data view is kept as the page's findings (findings.mjs dataViewFindings), which a run's brief reads; signalsText is how they are written.
import { placerOf, isChrome, CHROME as CHROME_PART, linkKey } from './place.mjs';

const CHROME = /(^|-)(header|footer|nav|navigation|menu|breadcrumbs?|cookie|consent|flags?|lang|language|locale|skip)(-|$)/;
// a block by the first class of an Optel source selector (".cards .card-body" → cards); the site's chrome is no block of the page
export const blockOfSource = (s) => { const m = /(?:^|[\s>])\.([a-z][a-z0-9-]*)/.exec(String(s || '')); const b = m?.[1]?.replace(/-(wrapper|container)$/, '') || null; return b && !CHROME.test(b) ? b : null; };
// where a visit came from, as people say it (Optel's "earned:search:google" → Google search)
const cap = (x) => (x ? x[0].toUpperCase() + x.slice(1) : x);
const NAMES = { chatgpt: 'ChatGPT', linkedin: 'LinkedIn', youtube: 'YouTube', bing: 'Bing', google: 'Google', perplexity: 'Perplexity', facebook: 'Facebook', x: 'X' };
export function channelName(c) { const [type, kind, who] = String(c || 'unknown').split(':'); const name = NAMES[who] || cap(who);
  if (kind === 'direct' || c === 'direct') return 'direct visits'; if (kind === 'search') return type === 'paid' ? `${name || 'search'} ads` : `${name || 'a'} search`;
  if (kind === 'ai' || kind === 'llm') return name || 'AI assistants'; if (kind === 'social') return type === 'paid' ? `${name || 'social'} ads` : name || 'social media'; if (kind === 'affiliate') return 'affiliates';
  if (kind === 'email') return 'email'; if (kind === 'referral') return who ? `links on ${who}` : 'links on other sites'; if (kind === 'display') return 'display ads'; return [kind, who].filter(Boolean).join(' ') || type || 'unknown'; }
const pct = (x) => Math.round(x * 100);
const where = (t) => { const p = String(t || ''); if (!p) return null; if (/^https?:/.test(p)) return 'another site'; const seg = p.split(/[?#]/)[0].split('/').filter(Boolean)[0]; return seg ? `/${seg}` : 'this page'; };

// one device's records (pack.byDevice[d]) as plain views: weight, visit, channel, blocks seen, clicks (block, destination). With the page's
// own blocks (a placer, place.mjs) what was seen and clicked is placed on them (seen and at: places in the page's list); without, a block is
// the first class of the recorded selector, as the site that was visited writes it
const viewsOf = (d, device, P = null) => (d?.views || []).map((r) => { const D = d.dict; const base = { w: r.w || 1, visit: !!r.v, device, channel: r.a >= 0 ? channelName(D[r.a]) : null };
  if (!P) return { ...base, seen: [...new Set((r.b || []).map((i) => blockOfSource(D[i])).filter(Boolean))], clicks: (r.c || []).filter((c) => !c[2]).map(([s, t]) => ({ block: blockOfSource(D[s]), to: where(D[t]) })) };
  // (parts: what this view saw or clicked that is placed, each with its block's place; lost: what it saw or clicked on the page that
  // could not be placed, a picture of the page's content, a block, a click outside the header and menus: where it got to is not fully known)
  const seen = new Set(); const parts = []; const lost = []; let picture = false;
  for (const i of r.b || []) { const at = P.view(D[i]); if (at != null) { seen.add(at); parts.push([`b ${D[i]}`, at]); } else if (!isChrome(D[i])) lost.push(`b ${D[i]}`); }
  for (const i of r.m || []) { const at = P.media(D[i]); if (at != null) { seen.add(at); parts.push([`m ${D[i]}`, at]); } else if (PICTURE.test(D[i]) && !FURNITURE.test(D[i])) { lost.push(`m ${D[i]}`); picture = true; } }
  const clicks = (r.c || []).filter((c) => !c[2]).map(([s, t]) => { const at = P.click(D[s], D[t]); const i = at && at !== CHROME_PART ? at.i : null; const k = `c ${D[s]}\u0000${D[t]}`;
    if (i != null) parts.push([k, i]); else if (at !== CHROME_PART) lost.push(k);
    // (what was clicked, for the block's most clicked things: the link's address as both pages write it, and its words on this page)
    return { block: i == null ? null : P.blocks[i].block, at: i, chrome: at === CHROME_PART, to: where(D[t]), ...(i != null ? { key: D[t] && !FILE.test(D[t]) ? linkKey(D[t]) : '', text: at.text || '' } : {}) }; });
  return { ...base, seen: [...seen], parts, lost, picture, clicks }; });
const DEVICES = ['mobile', 'desktop'];
// a picture of the page's content, as its file is named: not a logo, an icon or a spacer (the site's furniture, on every page)
const PICTURE = /\.(jpe?g|png|webp|avif|mp4|webm|mov)$/i; const FURNITURE = /logo|icon|sprite|spacer|pixel|placeholder|favicon/i;
// a click whose target is a file of the page (a picture opened, a video): no link to name
const FILE = /\.(png|jpe?g|gif|webp|avif|svg|mp4|webm|mov)(\?|#|$)|\/media_[0-9a-f]+/i;
const sum = (vs) => vs.reduce((a, v) => a + v.w, 0);
const r2 = (x) => pct(x) / 100;
// Shares that add to their whole: each row's weight over the total, to four places; what the rounding leaves over goes to the largest, so
// the parts of a bar, of a pie or of a column of the flow add to exactly 1. A row of no weight is left out, and one whose share rounds to 0
// (under 0.005% of the whole): what it weighed goes to the largest with the rest. Never a row of 0. (key: the share's name)
const wholeOf = (rows, total, key = 'share') => { const out = rows.filter((r) => r.w > 0).map(({ w, ...r }) => ({ ...r, [key]: +(w / total).toFixed(4) })).filter((r) => r[key] > 0); if (!out.length) return out;
  const off = +(1 - out.reduce((a, r) => a + r[key], 0)).toFixed(4); if (off) { const top = out.reduce((a, r) => (r[key] > a[key] ? r : a)); top[key] = +(top[key] + off).toFixed(4); } return out; };
const ranked = (m) => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
// The page's own blocks with what the visits say of each, in the page's order (placed views). Only a block with a reading of its own is
// listed: something of it seen, or a click in it. A view that saw or clicked a block got at least that far down the page, so it counts for
// every block above too: saw is the share of views that got as far as the block. Where the visits record nothing seen that far down, it is
// not known (null), never 0.
// saw is a floor wherever a view saw or clicked something that could not be placed: that part may lie at or below the block, and the view
// is not counted. So each block also gets the most it can be (most), counting those views in, unless the part is known to lie above the
// block: a part seen by (nearly) every view that saw a placed part of an earlier block comes before that part on the page, visitors going
// down a page in its order. most is left out where it equals saw: the number is certain. Each block carries its numbers per device.
const BEFORE = 0.15; const ANCHOR_MIN = 5;
function placedSections(views, P) {
  const W = sum(views) || 1; const depthOf = (v) => Math.max(-1, ...v.seen, ...v.clicks.map((c) => (c.at == null ? -1 : c.at)));
  const deepest = Math.max(-1, ...views.flatMap((v) => v.seen)); const own = new Set(views.flatMap((v) => v.parts.map(([, at]) => at)));
  // who saw each part (placed and not), and for a part that could not be placed the last block it can lie in (Infinity: anywhere)
  const who = new Map(); const at = new Map(); views.forEach((v, n) => { for (const [k, i] of v.parts) { if (!who.has(k)) who.set(k, new Set()); who.get(k).add(n); at.set(k, i); } for (const k of v.lost) { if (!who.has(k)) who.set(k, new Set()); who.get(k).add(n); } });
  const wOf = (set) => { let w = 0; for (const n of set) w += views[n].w; return w; };
  const anchors = [...at].map(([k, i]) => ({ i, set: who.get(k) })).filter((a) => a.set.size >= ANCHOR_MIN).map((a) => ({ ...a, w: wOf(a.set) }));
  const last = new Map(); for (const k of new Set(views.flatMap((v) => v.lost))) { const set = who.get(k); let j = Infinity;
    for (const a of anchors) { if (a.i >= j) continue; let out = 0; for (const n of a.set) if (!set.has(n)) out += views[n].w; if (out <= BEFORE * a.w) j = a.i; } last.set(k, j); }
  const depth = views.map(depthOf); const reach = views.map((v) => Math.max(-1, ...v.lost.map((k) => last.get(k)))); // the furthest block a view's unplaced parts may lie in
  const read = (vs) => { const w = sum(vs) || 1; const d = vs.map((v) => ({ w: v.w, d: depthOf(v), c: new Set(v.clicks.map((c) => c.at).filter((x) => x != null)) }));
    return (i) => ({ saw: i <= deepest ? r2(d.filter((x) => x.d >= i).reduce((a, x) => a + x.w, 0) / w) : null, clicked: r2(d.filter((x) => x.c.has(i)).reduce((a, x) => a + x.w, 0) / w) }); };
  const all = read(views); const by = DEVICES.map((dv) => { const vs = views.filter((v) => v.device === dv); return { dv, n: vs.length, of: read(vs) }; }).filter((x) => x.n);
  // each block's most clicked things (4 at most): a link by where it goes, with its words on this page; the share of the page's views that
  // clicked it (a view counts once for a thing, however often it clicked it)
  const hit = new Map(); for (const v of views) { const once = new Set(); for (const c of v.clicks) { if (c.at == null || (!c.key && !c.text)) continue; const k = `${c.at}\u0000${c.key}\u0000${c.text}`; if (once.has(k)) continue; once.add(k); hit.set(k, (hit.get(k) || 0) + v.w); } }
  const targetsOf = (i) => ranked(new Map([...hit].filter(([k]) => k.startsWith(`${i}\u0000`)))).map(([k, w]) => { const [, to, text] = k.split('\u0000'); return { ...(to ? { to } : {}), ...(text ? { text } : {}), share: r2(w / W) }; }).filter((x) => x.share > 0).slice(0, 4);
  let cap = 1;
  return P.blocks.map((b, i) => { const a = all(i);
    // (the most it can be: never more than the block above it)
    let most = null; if (a.saw != null) { let w = 0; views.forEach((v, n) => { if (depth[n] >= i || reach[n] >= i) w += v.w; }); most = Math.min(cap, Math.max(a.saw, r2(w / W))); cap = most; }
    if (!own.has(i) || (a.saw == null && !a.clicked)) return null;
    return { block: b.block, at: i, ...(b.text ? { text: b.text } : {}), ...(b.selector ? { selector: b.selector } : {}), saw: a.saw, ...(most != null && most > a.saw ? { most } : {}), clicked: a.clicked,
      devices: Object.fromEntries(by.map((x) => [x.dv, { ...x.of(i), sampled: x.n }])), ...(targetsOf(i).length ? { targets: targetsOf(i) } : {}) }; }).filter(Boolean).slice(0, 24);
}

// page: the page's own blocks as its browser lists them (place.mjs pageIndexOf); with them the view is said in the page's blocks, whatever
// markup the visits were recorded on. All the page's visits are read together, whichever device they came from; a device is a dimension of
// what is found (a block's numbers per device, the groups worth a variant), never a separate read.
export function dataView(pack, { blocks = [], page = null, friction = null } = {}) {
  const P = page?.blocks?.length ? placerOf(page, { path: pack?.path }) : null;
  const views = DEVICES.flatMap((dv) => viewsOf(pack?.byDevice?.[dv], dv, P)); const W = views.reduce((a, v) => a + v.w, 0) || 1;
  const visits = views.filter((v) => v.visit); const VW = visits.reduce((a, v) => a + v.w, 0) || 1;
  const bounceOf = (vs) => { const w = vs.reduce((a, v) => a + v.w, 0) || 1; return vs.filter((v) => !v.clicks.length).reduce((a, v) => a + v.w, 0) / w; };
  let sections;
  if (P) sections = placedSections(views, P);
  else {
    // the page's blocks: the ones Optel saw, in the order the page has them when given (ties by name: the same views in any order, the same view)
    const seenAll = new Map(); for (const v of views) { for (const b of v.seen) seenAll.set(b, (seenAll.get(b) || 0) + v.w); for (const c of v.clicks) if (c.block && !seenAll.has(c.block)) seenAll.set(c.block, 0); }
    const order = [...new Set([...blocks.filter((b) => seenAll.has(b)), ...[...seenAll.keys()].sort((a, b) => seenAll.get(b) - seenAll.get(a) || a.localeCompare(b))])];
    // (visits that record nothing as seen, a site that does not report its blocks: how many saw a block is not known, never 0)
    const sighted = views.some((v) => v.seen.length);
    sections = order.slice(0, 16).map((b) => { const clicked = views.filter((v) => v.clicks.some((c) => c.block === b)); return { block: b, saw: sighted ? pct((seenAll.get(b) || 0) / W) / 100 : null, clicked: pct(sum(clicked) / W) / 100 }; })
      .filter((x) => x.saw != null || x.clicked); }
  // where a click was, for the flow: the block it was placed in, the site's header and menus (no block of the page), or elsewhere on the page
  const inOf = (c) => c.block || (c.chrome ? 'the header or menus' : 'elsewhere on the page');
  // the flow, over visits: where they came from → the block they first clicked in (or no click) → where that click went
  const top = (m, n) => new Set([...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([k]) => k));
  const chW = new Map(), blW = new Map(), toW = new Map(); for (const v of visits) { const c = v.clicks[0]; chW.set(v.channel || 'unknown', (chW.get(v.channel || 'unknown') || 0) + v.w); if (c) { blW.set(inOf(c), (blW.get(inOf(c)) || 0) + v.w); toW.set(c.to || 'this page', (toW.get(c.to || 'this page') || 0) + v.w); } }
  const chs = top(chW, 5), bls = top(blW, 6), tos = top(toW, 5); const links = new Map(); const add = (a, b, w) => { const k = `${a}\u0000${b}`; links.set(k, (links.get(k) || 0) + w); };
  for (const v of visits) { const c = v.clicks[0]; const ch = `from ${chs.has(v.channel || 'unknown') ? v.channel || 'unknown' : 'other sources'}`;
    if (!c) { add(ch, 'left without a click', v.w); continue; } const bl = `clicked in ${bls.has(inOf(c)) ? inOf(c) : 'other blocks'}`; add(ch, bl, v.w); add(bl, `to ${tos.has(c.to || 'this page') ? c.to || 'this page' : 'other pages'}`, v.w); }
  const flowLinks = [...links].map(([k, w]) => { const [source, target] = k.split('\u0000'); return { source, target, value: +(w / VW).toFixed(4) }; }).filter((l) => l.value >= 0.005)
    .sort((a, b) => b.value - a.value || a.source.localeCompare(b.source) || a.target.localeCompare(b.target));
  // The flow as whole paths, for a chart whose columns each add to their whole: one row for each (where a visit came from, what it did,
  // where it went), named as the links name them; a visit that left has no "to" (null). Nothing small is dropped: a row under 0.5% of visits
  // is folded into the "other" row of where it went, then of the block, then of the source. by: what colours the row (its source).
  const vw = sum(visits); const pathW = new Map(); const doesW = { left: 0, clicked: 0, went: 0 };
  for (const v of visits) { const c = v.clicks[0]; const to = c ? c.to || 'this page' : ''; doesW[!c ? 'left' : to === 'this page' ? 'clicked' : 'went'] += v.w;
    const k = [chs.has(v.channel || 'unknown') ? v.channel || 'unknown' : 'other sources', c ? (bls.has(inOf(c)) ? inOf(c) : 'other blocks') : '', c ? (tos.has(to) ? to : 'other pages') : ''].join('\u0000'); pathW.set(k, (pathW.get(k) || 0) + v.w); }
  let folded = pathW; for (const f of [([a, b]) => [a, b, b ? 'other pages' : ''], ([a, b, c]) => [a, b ? 'other blocks' : '', c], ([, b, c]) => ['other sources', b, c]]) { const next = new Map();
    for (const [k, w] of folded) { const k2 = w / VW < 0.005 ? f(k.split('\u0000')).join('\u0000') : k; next.set(k2, (next.get(k2) || 0) + w); } folded = next; }
  const paths = wholeOf([...folded].map(([k, w]) => { const [a, b, c] = k.split('\u0000'); return { from: `from ${a}`, did: b ? `clicked in ${b}` : 'left without a click', to: b ? `to ${c}` : null, by: a, w }; }), vw, 'value')
    .sort((a, b) => b.value - a.value || a.from.localeCompare(b.from) || a.did.localeCompare(b.did) || String(a.to).localeCompare(String(b.to)));
  const flow = { nodes: [...new Set(flowLinks.flatMap((l) => [l.source, l.target]))], links: flowLinks, ...(paths.length ? { paths } : {}) };
  // groups: device × where the visit came from; worth a variant when big enough and behaving unlike the page as a whole
  const all = bounceOf(visits); const groups = new Map(); for (const v of visits) { const k = `${v.device}|${v.channel || 'unknown'}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(v); }
  const gs = [...groups].map(([k, vs]) => { const [device, channel] = k.split('|'); const share = sum(vs) / VW; const bounce = bounceOf(vs); const bw = new Map(); for (const v of vs) for (const c of v.clicks) if (c.block) bw.set(c.block, (bw.get(c.block) || 0) + v.w);
    const topBlock = [...bw].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || null; return { key: k, device, channel, share: +share.toFixed(3), bounce: +bounce.toFixed(3), topBlock, score: share * (1 + Math.abs(bounce - all) * 3) }; })
    .filter((g) => g.share >= 0.05).sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  const worth = gs.slice(0, 3).map(({ score, ...g }) => ({ ...g, label: `${g.device === 'mobile' ? 'Phone' : 'Desktop'} visitors from ${g.channel}` }));
  const facts = { views: Math.round(pack?.byDevice ? ['mobile', 'desktop'].reduce((a, d) => a + (pack.byDevice[d]?.estViews || 0), 0) : W), days: pack?.days || null, sampled: views.length, bounce: +all.toFixed(3),
    devices: ['mobile', 'desktop'].map((d) => ({ device: d, share: pack?.byDevice?.[d]?.deviceShare ?? null })) };
  // (placed: of the clicks on the page itself, not its header or menus, the share that could not be placed on one of its blocks)
  // (unseen: the share of views that saw a picture of the page that could not be placed; what that does to each block's reach is the
  // block's own to say: its most)
  // what visits do here (left without a click, clicked something that stays here, went to another page) and where they come from (the 5
  // largest sources and the rest as "other sources"): each adds to 1
  const does = wholeOf(['left', 'clicked', 'went'].map((key) => ({ key, w: doesW[key] })), vw); if (does.length) facts.does = does;
  const channels = wholeOf([...ranked(chW).filter(([k]) => chs.has(k)).map(([name, w]) => ({ name, w })), { name: 'other sources', w: ranked(chW).filter(([k]) => !chs.has(k)).reduce((a, [, w]) => a + w, 0) }], vw); if (channels.length) facts.channels = channels;
  // a block's clicks that go nowhere, from the friction read of the same visits when the caller made one (friction.mjs frictionOfPack)
  if (friction?.groups) for (const x of sections) { const dead = friction.groups.filter((g) => g?.kind === 'nowhere' && g.block === x.block && (!g.on || ((g.on.selector || '') === (x.selector || '') && (g.on.text || '') === (x.text || '')))).slice(0, 4)
    .map((g) => ({ part: g.part, selector: g.selector, ...(g.text ? { text: g.text } : {}), share: g.share, ...(g.views != null ? { views: g.views } : {}) })); if (dead.length) x.dead = dead; }
  if (P) facts.unseen = +(views.filter((v) => v.picture).reduce((a, v) => a + v.w, 0) / W).toFixed(3);
  if (P) { const cs = views.flatMap((v) => v.clicks.filter((c) => !c.chrome).map((c) => ({ w: v.w, at: c.at }))); const cw = cs.reduce((a, c) => a + c.w, 0); facts.unplaced = cw ? +(cs.filter((c) => c.at == null).reduce((a, c) => a + c.w, 0) / cw).toFixed(3) : 0; }
  return { facts, flow, sections, groups: worth, followUp: followUpOf(worth, facts) };
}

// the default follow-up: one variant per group worth one, said with its numbers; the creator edits it and adds context
export function followUpOf(groups, facts) {
  if (!groups.length) return 'Make 3 variants of this page, each testing a different idea of what visitors come for, keeping its content.';
  const one = (g) => `${g.label} (${pct(g.share)}% of visits, ${pct(g.bounce)}% leave without a click${g.topBlock ? `, most clicks in ${g.topBlock}` : ''})`;
  return `Make ${groups.length} variant${groups.length === 1 ? '' : 's'} of this page, one for each group: ${groups.map(one).join('; ')}. Across the page ${pct(facts.bounce)}% of visits leave without a click. Keep the page's content and voice; change what each group meets first and what it is offered.`;
}

// A data view the creator's browser made (the extension's background reads the pack and runs dataView: BROWSER.md, step 3), checked and
// trimmed to dataView's shape before it is kept: its numbers in range, its names short, its labels and follow-up written here again from
// what it holds; where the data comes from is the server's to say (`source`). Else null.
const clip = (s, n) => String(s ?? '').slice(0, n);
const numIn = (v, lo = 0, hi = 1e12) => (v != null && Number.isFinite(+v) && +v >= lo && +v <= hi ? +v : null);
const shareOf = (v) => numIn(v, 0, 1);
const BLOCK = /^[a-z][a-z0-9-]{0,60}$/;
const DOES = ['left', 'clicked', 'went'];
const near1 = (rows, key = 'share') => rows.length > 0 && Math.abs(rows.reduce((a, r) => a + r[key], 0) - 1) <= 0.005;
// a block's most clicked things and its clicks that go nowhere, as dataView writes them: 4 of each at most
const targetsIn = (list) => (Array.isArray(list) ? list : []).slice(0, 4).map((t) => ({ ...(clip(t?.to, 300) ? { to: clip(t.to, 300) } : {}), ...(clip(t?.text, 80) ? { text: clip(t.text, 80) } : {}), share: shareOf(t?.share) })).filter((t) => (t.to || t.text) && t.share);
const deadIn = (list) => (Array.isArray(list) ? list : []).slice(0, 4).map((g) => ({ part: clip(g?.part, 60), selector: clip(g?.selector, 300), ...(clip(g?.text, 80) ? { text: clip(g.text, 80) } : {}), share: shareOf(g?.share), ...(shareOf(g?.views) != null ? { views: shareOf(g.views) } : {}) })).filter((g) => g.part && g.share);
// what visits do and where they come from, read from a flow's links (a view made before it carried them)
function fromLinks(links) { const src = new Map(); const w = { left: 0, clicked: 0, went: 0 };
  for (const l of links) { if (l.source.startsWith('from ')) src.set(l.source.slice(5), (src.get(l.source.slice(5)) || 0) + l.value);
    if (l.target === 'left without a click') w.left += l.value; else if (l.source.startsWith('clicked in ')) w[l.target === 'to this page' ? 'clicked' : 'went'] += l.value; }
  const known = [...src.values()].reduce((a, b) => a + b, 0); const acts = w.left + w.clicked + w.went; const ok = (x) => x >= 0.9 && x <= 1.005; const out = {};
  if (ok(known)) { const rest = Math.max(0, 1 - known) + (src.get('other sources') || 0); src.delete('other sources'); out.channels = wholeOf([...ranked(src).slice(0, 5).map(([name, v]) => ({ name, w: v })), { name: 'other sources', w: rest + ranked(src).slice(5).reduce((a, [, v]) => a + v, 0) }], Math.max(1, known)); }
  if (ok(acts)) out.does = wholeOf(DOES.map((key) => ({ key, w: w[key] })), acts);
  return out; }
export function dataViewOf(d, source = {}) {
  if (!d || typeof d !== 'object' || !d.facts || typeof d.facts !== 'object') return null;
  const f = d.facts; const views = numIn(f.views); const sampled = numIn(f.sampled); if (views == null || sampled == null) return null;
  const devs = Array.isArray(f.devices) ? f.devices : [];
  const facts = { views: Math.round(views), days: numIn(f.days, 0, 3650), sampled: Math.round(sampled), bounce: shareOf(f.bounce) ?? 0, devices: DEVICES.map((device) => ({ device, share: shareOf(devs.find((x) => x?.device === device)?.share) })) , ...(shareOf(f.unplaced) != null ? { unplaced: shareOf(f.unplaced) } : {}), ...(shareOf(f.unseen) != null ? { unseen: shareOf(f.unseen) } : {}) };
  const links = (Array.isArray(d.flow?.links) ? d.flow.links : []).slice(0, 80).map((l) => ({ source: clip(l?.source, 120), target: clip(l?.target, 120), value: shareOf(l?.value) })).filter((l) => l.source && l.target && l.value);
  // (the whole paths of the flow, when the view has them and they add to their whole; else none, and the chart is drawn from the links)
  // (a row of 0, which a view made before wholeOf left them out can hold, goes by itself; any other row that does not hold drops the paths)
  const given = (Array.isArray(d.flow?.paths) ? d.flow.paths.slice(0, 240) : []).filter((x) => x?.value !== 0); const paths = given.map((x) => ({ from: clip(x?.from, 120), did: clip(x?.did, 120), to: x?.to == null ? null : clip(x.to, 120), value: shareOf(x?.value), ...(clip(x?.by, 120) ? { by: clip(x.by, 120) } : {}) })).filter((x) => x.from && x.did && x.value);
  const flow = { nodes: [...new Set(links.flatMap((l) => [l.source, l.target]))], links, ...(paths.length && paths.length === given.length && near1(paths, 'value') ? { paths } : {}) };
  // what visits do and where they come from: as given when they add to their whole; a view made before it had them is filled in from its
  // links, when the links account for the visits (nine in ten or more: what they left out, each under 0.5%, is the rest)
  const does = (Array.isArray(f.does) ? f.does : []).slice(0, 3).map((x) => ({ key: x?.key, share: shareOf(x?.share) })).filter((x, i, a) => DOES.includes(x.key) && x.share && a.findIndex((y) => y.key === x.key) === i);
  const channels = (Array.isArray(f.channels) ? f.channels : []).slice(0, 6).map((x) => ({ name: clip(x?.name, 80), share: shareOf(x?.share) })).filter((x) => x.name && x.share);
  const filled = near1(does) && near1(channels) ? null : fromLinks(links);
  if (near1(does)) facts.does = does; else if (filled.does) facts.does = filled.does;
  if (near1(channels)) facts.channels = channels; else if (filled.channels) facts.channels = filled.channels;
  // (a block placed on the page carries its place, its words and where it is; a block nobody is recorded to have seen has no saw: null)
  const devOf = (v) => (v && typeof v === 'object' ? Object.fromEntries(DEVICES.filter((dv) => v[dv] && typeof v[dv] === 'object').map((dv) => [dv, { saw: shareOf(v[dv].saw), clicked: shareOf(v[dv].clicked) ?? 0, sampled: Math.round(numIn(v[dv].sampled) ?? 0) }])) : null);
  const sections = (Array.isArray(d.sections) ? d.sections : []).slice(0, 24).filter((x) => BLOCK.test(x?.block || '')).map((x) => { const at = numIn(x.at, 0, 500); const dev = devOf(x.devices);
    return { block: x.block, ...(at != null ? { at: Math.round(at) } : {}), ...(clip(x.text, 120) ? { text: clip(x.text, 120) } : {}), ...(clip(x.selector, 300) ? { selector: clip(x.selector, 300) } : {}),
      saw: x.saw === null ? null : shareOf(x.saw) ?? 0, ...(x.saw != null && shareOf(x.most) > (shareOf(x.saw) ?? 0) ? { most: shareOf(x.most) } : {}), clicked: shareOf(x.clicked) ?? 0, ...(dev && Object.keys(dev).length ? { devices: dev } : {}),
      ...(targetsIn(x.targets).length ? { targets: targetsIn(x.targets) } : {}), ...(deadIn(x.dead).length ? { dead: deadIn(x.dead) } : {}) }; });
  const groups = (Array.isArray(d.groups) ? d.groups : []).slice(0, 3).filter((g) => DEVICES.includes(g?.device) && shareOf(g.share) != null).map((g) => { const channel = clip(g.channel || 'unknown', 80);
    return { key: `${g.device}|${channel}`, device: g.device, channel, share: shareOf(g.share), bounce: shareOf(g.bounce) ?? 0, topBlock: BLOCK.test(g.topBlock || '') ? g.topBlock : null, label: `${g.device === 'mobile' ? 'Phone' : 'Desktop'} visitors from ${channel}` }; });
  return { facts, flow, sections, groups, followUp: followUpOf(groups, facts), source: { domain: clip(source.domain, 160), path: clip(source.path, 300), mapped: !!source.mapped } };
}

// the facts a variant may cite, as plain lines for the agent
// the audiences an audiences skill sized in the creator's browser (skills.mjs): what the run cites as its facts
export const audiencesText = (d) => { const a = d.audiences || []; const f = d.facts || {}; const src = d.source || {};
  return [`Audiences of ${src.domain || 'the page'}${src.path ? src.path : ''} from its real traffic (${d.skill?.id || 'an audiences skill'}${src.start ? `, ${String(src.start).slice(0, 10)} to ${String(src.end || '').slice(0, 10)}` : ''}): ${f.views || '?'} views (${f.sampled || '?'} sampled)${f.didNothing != null ? `; ${pct(f.didNothing)}% did nothing on the page` : ''}.`,
    ...a.map((x) => `- ${x.label}: ${pct(x.share)}% of views (${x.sampled} sampled${x.lowSample ? ', too few to judge' : ''}${x.modelled ? ', estimated' : ''}${x.firstVisitAssumed ? ', an upper bound' : ''})${x.didNothing != null ? `; ${pct(x.didNothing)}% did nothing` : ''}${x.goalRate != null ? `; ${pct(x.goalRate)}% reach its goal${x.goal ? ` (${x.goal})` : ''}` : ''}${x.topClicks?.length ? `; top clicks: ${x.topClicks.slice(0, 4).map((c) => `${c.label} ${pct(c.share)}%`).join(', ')}` : ''}${x.experience ? `; the experience it is for: ${x.experience}` : ''}.`)].join('\n'); };
export const signalsText = (d) => (d?.audiences ? audiencesText(d) : [`${d.facts.views} views${d.facts.days ? ` in ${d.facts.days} days` : ''} (${d.facts.sampled} sampled); ${pct(d.facts.bounce)}% of visits leave without a click; ${d.facts.devices.map((x) => `${x.device} ${x.share == null ? '?' : pct(x.share)}%`).join(', ')}.`,
  `Blocks (share of views that saw it / clicked in it): ${d.sections.map((s) => `${s.block} ${s.saw == null ? '?' : `${pct(s.saw)}%`}/${pct(s.clicked)}%`).join(', ')}.`,
  `Groups worth a variant: ${d.groups.map((g) => `${g.label}: ${pct(g.share)}% of visits, ${pct(g.bounce)}% leave without a click${g.topBlock ? `, most clicks in ${g.topBlock}` : ''}`).join('; ') || 'none stands out'}.`,
  `Flow of visits: ${d.flow.links.slice(0, 14).map((l) => `${l.source} → ${l.target} ${pct(l.value)}%`).join('; ')}.`].join('\n'));
